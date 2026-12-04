# САФУ课表 Web

适配手机和电脑的 111621、111619 课表，支持列表、周、月和中俄语。课表时间为莫斯科时间。

GitHub Pages 的发布来源设为 GitHub Actions。同步工作流可手动运行，定时触发间隔为五分钟。它从学校的 iCalendar 接口读取数据，并将网页和 JSON 快照一起发布。拉取失败时，已部署的快照继续可读。

本地预览需要 Python 3 和 JDK 17 或更新版本。运行 python sync/build.py 获取数据并生成 dist，再用 python -m http.server 8765 --directory dist 启动预览。
