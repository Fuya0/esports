# 电竞宝典

[访问电竞宝典](https://fuya0.github.io/esports/) · [职业选手](https://fuya0.github.io/esports/#/players) · [外设库](https://fuya0.github.io/esports/#/gear) · [鼠标灵敏度测试](https://fuya0.github.io/esports/#/trainer)

个人电竞工具，收录 CS2、VALORANT 和英雄联盟的公开选手设置。支持按设备反查使用者、换算 DPI、收藏配置以及鼠标灵敏度盲测。选手资料页标有数据来源和核对时间。收藏和测试记录保存在当前浏览器。

使用 Python 3 在仓库根目录运行 `python -m http.server 4387 --bind 127.0.0.1 --directory site`，打开 <http://127.0.0.1:4387/> 即可预览。鼠标测试需要桌面浏览器支持原始输入和指针锁定。

GitHub Actions 只将 `site/` 目录发布到此仓库的 GitHub Pages。站点使用相对资源路径，无需配置域名。

## 选手资料

每周一北京时间 04:37 计划更新一次。也可在 [Publish playbook](https://github.com/Fuya0/esports/actions/workflows/publish.yml) 选择 Run workflow 手动更新。推送到 main 时只做校验和部署。

- [CS2Settings](https://cs2settings.com/players) 提供 CS2 选手和队伍的公开资料。
- EsportSettings 提供 [VALORANT](https://esportsettings.com/game/valorant/) 和 [英雄联盟](https://esportsettings.com/game/leagueoflegends/) 的公开资料。
- 早期人工整理的补充资料链接保留在选手档案中。日期代表最近采集时间，选手可能已更换装备或设置。

手动运行时可用 `all` 更新全部、`cs2` 只更新 CS2、`arena` 只更新 VALORANT 和英雄联盟。定时任务默认更新全部。

脚本按站点访问规则限速读取公开 HTML，更新榜单和常用选手。校验失败或暂时缺席的选手保留上次记录。全部来源失败时停止发布。更新成功后仅将 `site/data.js` 写回本仓库，使用 GitHub Actions 提供的临时权限，无需个人令牌。

本地运行需要 Python 3.12。仅检查已有数据时运行 `python scripts/refresh.py --check`，运行测试使用 `python -m unittest discover -s scripts`。需要手动同步时，先用 `python -m pip install -r scripts/requirements.txt` 安装依赖，再执行 `python scripts/refresh.py`。

选手、队伍、产品与游戏的名称、标识及图片归各自权利人所有。本站与各赛事及厂商无隶属关系。
