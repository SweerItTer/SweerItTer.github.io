# 在 WSL 里给 OMP 装 Figma MCP：授权页怎么没弹出来？

这次最坑的是，我问 OMP 有没有 `xdg-open`，它说有。换成普通的 `sh` 再问一遍，没了。

当时 OMP 跑在 WSL2 里，Chrome 装在 Windows 上。我用的是 [Figma 官方远程 MCP](https://mcp.figma.com/mcp)，没装 Figma 桌面端。最后连上用了 11 秒，前面光等一个没弹出来的授权页就等了整整一分钟。

## 地址没写错，为什么报 stdio？

我手动改了 `~/.omp/agent/mcp.json`，一开始只填了 `url`。在 OMP 内置 shell 里执行：

```sh
o2ctl mcp status figma
```

结果里有这么几行：

```text
transport: http
status: disconnected
tools: none
error: HTTP 401: Unauthorized
```

`401` 说明已经收到了服务端的响应。再看响应头，Figma 要求的是 `mcp:connect` 授权。于是我执行 `o2ctl mcp reconnect figma`，这回的报错就有意思了：

```text
stdio servers manage their own credentials, so OMP has no OAuth to reauthorize.
```

刚才还说是 HTTP，怎么重连又成了 stdio？我这版 OMP 在显示连接状态和重新授权时，对省略 `type` 的配置处理不一致。把类型写明白就能过这一关：

```json
{
  "mcpServers": {
    "figma": {
      "type": "http",
      "url": "https://mcp.figma.com/mcp"
    }
  }
}
```

如果已经配了别的 MCP，只把 `figma` 这一项合并进 `mcpServers`，别覆盖整个文件。

再重连，没报 stdio 了。等了 60 秒，超时。切到 Windows 看了眼 Chrome，连个新标签页都没有。

## 到底是谁找得到 xdg-open？

下面两条命令都在 OMP 内置 shell 里执行：

```sh
type -a xdg-open
# xdg-open is a shell builtin

/bin/sh -c 'command -v xdg-open'
# 没有输出
```

第一条找到的是 OMP 内置命令。另一个进程要按 `PATH` 启动名叫 `xdg-open` 的可执行文件，内置命令帮不上忙。这也解释了为什么在聊天里让 OMP 打开网址，和 MCP 客户端自己发起登录，是两回事。

那 `gio` 呢？我这台机器上有 `/usr/bin/gio`，但跑 `gio mime x-scheme-handler/https`，得到的是 `No default applications for “x-scheme-handler/https”`。

`xdg-open` 是桌面环境通用的打开入口，XDG 来自 X Desktop Group。`gio open` 是 GLib 的 GIO（GObject I/O）提供的命令，能按应用关联打开网址。这里有两个独立的问题：调用方找不到 `xdg-open`，而且就算转给 `gio`，它也不知道该用什么浏览器打开 HTTPS 链接。

## 借 Windows 的 Chrome 用一次

Windows 已经知道默认浏览器是 Chrome。那就让 WSL 把网址交给 `powershell.exe`，由 `Start-Process` 打开。先在 **WSL 普通终端** 里确认这条路能走通：

```sh
powershell.exe -NoProfile -Command 'Start-Process https://www.figma.com/'
```

如果能打开 Figma 首页，再做临时转接。下面是我当时脚本的精简版，去掉了用来确认启动成功的 `touch`。前提是 `~/.local/bin` 已经在 OMP 的 `PATH` 里，而且没有现成的外部 `xdg-open`。有的话先排查原来的程序，别覆盖它。

```sh
mkdir -p "$HOME/.local/bin"
bridge=$(mktemp -d)
cat > "$bridge/xdg-open" <<'SH'
#!/bin/sh
case "$1" in
  https://www.figma.com/*|https://figma.com/*|https://api.figma.com/*|https://mcp.figma.com/*) ;;
  *) exec gio open "$@" ;;
esac
printf '%s\n' "$1" | powershell.exe -NoProfile -NonInteractive \
  -Command '$url = [Console]::ReadLine(); Start-Process -FilePath $url'
SH
chmod +x "$bridge/xdg-open"
ln -s "$bridge/xdg-open" "$HOME/.local/bin/xdg-open"
```

这里特意用标准输入传网址。OAuth 链接里一串 `&` 和参数，直接把它拼进 PowerShell 命令，既容易把参数拆散，又会把数据当代码解释。也别把完整授权链接贴到日志或文章里。

保留这个终端，回到 **OMP 内置 shell** 执行：

```sh
/bin/sh -c 'command -v xdg-open'
o2ctl mcp reconnect figma
```

这次第一条应该能打印出刚建的路径。第二条执行后，Windows Chrome 终于弹出了 Figma 授权页。点完授权，OMP 返回：

```text
reconnected figma (http, connected): 61 tools
```

我又让 OMP 调了一次 Figma 的 `whoami`，能拿到当前登录账号，才算验证完。工具数量是我当时看到的，不用对着 61 这个数字排错。

## 用完撤掉

回到刚才创建脚本的 WSL 终端，只删除自己建的链接和脚本：

```sh
link="$HOME/.local/bin/xdg-open"
if [ -n "$bridge" ] && [ "$(readlink "$link")" = "$bridge/xdg-open" ]; then
  rm "$link" "$bridge/xdg-open"
  rmdir "$bridge"
fi
```

我在撤掉脚本之后调用的 `whoami` 仍然成功。这个转接只负责打开授权页，平时读设计稿不需要 Chrome 帮忙。以后如果要重新走浏览器授权，而 WSL 仍然没有配置网址打开方式，就还得再借一次。
