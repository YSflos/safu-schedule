# САФУ课表 Web

适配手机和电脑的 111621、111619 课表，支持列表、周、月和中俄语。课表时间为莫斯科时间。

GitHub Pages 使用 GitHub Actions 发布网页和课表快照。页面打开、点击刷新或保持在前台时，会请求公开课表接口。接口使用 sync/live-worker.mjs 读取学校的 iCalendar 数据，响应可在边缘缓存 30 秒。实时接口暂时无法读取时，页面使用 GitHub Pages 上的快照。备用同步工作流也可手动运行，并配置了五分钟的定时触发间隔。

本地预览需要 Python 3 和 JDK 17 或更新版本。运行 python sync/build.py 获取数据并生成 dist，再用 python -m http.server 8765 --directory dist 启动预览。
