from pathlib import Path
import shutil
import subprocess
import tempfile
import time
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent
GROUPS = {"111621": "20991", "111619": "20994"}
LIMIT = 4_000_000


def download(code, oid):
    url = f"https://ruz.narfu.ru/?icalendar&oid={oid}&cod={code}"
    request = Request(url, headers={
        "User-Agent": "SAFU-Schedule-Web/1.0",
        "Accept": "text/calendar",
    })
    for attempt in range(3):
        try:
            with urlopen(request, timeout=20) as response:
                data = response.read(LIMIT + 1)
                if len(data) > LIMIT:
                    raise OSError("Calendar exceeds 4 MB")
                return data
        except OSError as error:
            if attempt == 2:
                raise OSError(f"Unable to obtain calendar {code}") from error
            time.sleep(2 * (attempt + 1))


def main():
    with tempfile.TemporaryDirectory(prefix="safu-schedule-") as temporary:
        work = Path(temporary)
        calendars = []
        for code, oid in GROUPS.items():
            calendar = work / f"{code}.ics"
            calendar.write_bytes(download(code, oid))
            calendars.append(calendar)
        classes = work / "classes"
        classes.mkdir()
        subprocess.run(["javac", "-encoding", "UTF-8", "-d", str(classes),
                        *map(str, sorted((ROOT / "sync").glob("*.java")))], check=True)
        snapshot = work / "schedule.json"
        subprocess.run(["java", "-cp", str(classes), "ru.narfu.ruz.next.Snapshot",
                        str(snapshot), *map(str, calendars)], check=True)
        output = ROOT / "dist"
        shutil.copytree(ROOT / "web", output, dirs_exist_ok=True)
        shutil.copyfile(snapshot, output / "schedule.json")


if __name__ == "__main__":
    main()
