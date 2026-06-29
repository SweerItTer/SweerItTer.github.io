
SSH 其实不只是“远程登录”, 它更像一个 **安全通道工具箱**。

---
先来个开胃小菜 `ssh -L`

`ssh -L` 本质就是:

```text
在本机开一个监听端口
        v
收到访问这个本机端口的数据
        v
把数据塞进 SSH 加密连接
        v
远程 SSH 服务器收到后, 再替你访问目标地址:目标端口
```

比如:

```bash
ssh -N -L 8317:127.0.0.1:8317 user@remote-server
```

含义就是:

```text
你本机访问:
127.0.0.1:8317

SSH 会把这个流量转到:
remote-server

然后 remote-server 再访问:
remote-server 自己的 127.0.0.1:8317
```

重点就是这个:

```text
-L 后面的目标地址, 是从远程服务器视角看的
```

所以这里的第二个 `127.0.0.1` 不是你本机, 而是远程服务器自己。

---

可以把它记成一句话:

```text
ssh -L = 把远程服务器能访问到的端口, 拉到我的本机 localhost 上
```

所以它特别适合这种安全模式:

```text
远程 sql:
host: "127.0.0.1"
port: 3306

本机:
ssh -N -L 3306:127.0.0.1:3306 user@remote-server // -N 表述只建立通道不发命令, 若想要后台运行,则: -fN 即可

本机客户端:
通过 127.0.0.1:3306 访问到远程数据库(不用专门配置数据库用户放行的远程来源 IP) ps:数据库账号密码还是要有
```

这样 远端服务器 表面上没有暴露公网, 但你本机却可以像访问本地服务一样访问它。

---

你刚理解了 `ssh -L`, 后面很多“黑科技”其实都是基于同一个思想:

```text
用 SSH 先建立一条可信加密通道,
然后把 shell, 端口, 文件, 代理, Git, 内网访问都塞进去
```

步入正文吧

---

## 1. `ssh -L`, 把远程端口拉到本地

你刚刚理解的这个:

```bash
ssh -N -L 8317:127.0.0.1:8317 user@server
```

含义:

```text
本机 127.0.0.1:8317
    -> SSH 隧道
        -> server 视角的 127.0.0.1:8317
```

适合:

```text
远程 CPA
远程数据库
远程 Grafana
远程管理面板
只监听 localhost 的服务
```

这是最常用的 SSH 隧道。

---

## 2. `ssh -R`, 反向端口转发, 把本地端口暴露给远程

这个和 `-L` 方向相反。

比如你本机有一个开发服务:

```text
本机 127.0.0.1:3000
```

但是远程服务器访问不到你本机。你可以:

```bash
ssh -N -R 9000:127.0.0.1:3000 user@server
```

含义是:

```text
远程服务器 127.0.0.1:9000
    -> SSH 隧道
        -> 你本机 127.0.0.1:3000
```

也就是说, 远程服务器访问:

```bash
curl http://127.0.0.1:9000
```

实际访问的是你本机的:

```text
127.0.0.1:3000
```

这个非常适合:

```text
把本机调试服务临时给远程服务器访问
让远程服务器回调你本地服务
远程机器没有公网 IP, 但能主动 SSH 出去
调试 Webhook
调试 OAuth callback
```

如果你玩过 frp, ngrok, cloudflared tunnel, 本质上 `ssh -R` 就是一个简化版。

---

## 3. `ssh -D`, 本地 SOCKS5 代理

这个也很常用:

```bash
ssh -N -D 1080 user@server
```

它会在你本机开一个 SOCKS5 代理:

```text
127.0.0.1:1080
```

然后你可以让浏览器, curl, git, 其他工具走这个代理。

比如:

```bash
curl --socks5 127.0.0.1:1080 https://example.com
```

含义是:

```text
你的请求
    -> 本机 SOCKS5
        -> SSH 隧道
            -> server 从它自己的网络环境访问目标网站
```

适合:

```text
临时让本机流量走远程服务器网络
访问只有服务器网络能访问的资源
绕过本地网络限制
排查“我本机访问失败, 服务器访问正常”的问题
```

和 `-L` 的区别:

```text
-L 是固定转发一个目标端口
-D 是动态代理, 目标地址由客户端请求决定
```

---

## 4. `scp` / `sftp`, 通过 SSH 传文件

最直接:

```bash
scp local.txt user@server:/tmp/
```

从远程拉回来:

```bash
scp user@server:/tmp/log.txt .
```

复制目录:

```bash
scp -r ./build user@server:/tmp/build
```

不过现在更推荐用 `rsync` 走 SSH, 因为它可以增量同步:

```bash
rsync -avz ./build/ user@server:/tmp/build/
```

适合你的嵌入式开发场景:

```text
本机编译好程序
rsync 到板子或远程服务器
然后 ssh 上去运行
```

比如:

```bash
rsync -avz ./EdgeVision root@192.168.1.100:/opt/app/
ssh root@192.168.1.100 'cd /opt/app && ./EdgeVision'
```

---

## 5. 远程执行命令, 不进入交互 shell

很多人只会:

```bash
ssh user@server
```

然后手动敲命令。

其实可以直接:

```bash
ssh user@server 'uname -a'
```

或者:

```bash
ssh root@board 'systemctl restart cpa'
```

甚至可以串联:

```bash
ssh root@board 'cd /opt/app && chmod +x EdgeVision && ./EdgeVision'
```

这对自动化非常好用。

你可以写部署脚本:

```bash
rsync -avz ./app root@board:/opt/app/
ssh root@board 'pkill app || true; /opt/app/app > /tmp/app.log 2>&1 &'
```

---

## 6. `ssh -J`, 跳板机登录

如果目标机器不能直接访问, 但你能访问一台跳板机:

```text
你电脑 -> jump-server -> target-server
```

可以:

```bash
ssh -J user@jump-server user@target-server
```

或者端口转发也可以配合跳板机:

```bash
ssh -J user@jump-server -N -L 8317:127.0.0.1:8317 user@target-server
```

这表示:

```text
本机 8317
    -> jump-server
        -> target-server
            -> target-server 的 127.0.0.1:8317
```

这个在公司内网, 云服务器内网, 实验室服务器里很常见。

---

## 7. `ProxyJump` 写进 SSH 配置, 省掉长命令

编辑:

```bash
~/.ssh/config
```

写:

```sshconfig
Host jump
    HostName 1.2.3.4
    User ubuntu

Host board
    HostName 192.168.1.100
    User root
    ProxyJump jump
```

之后你直接:

```bash
ssh board
```

它会自动走:

```text
你 -> jump -> board
```

不用每次写 `ssh -J ...`。

---

## 8. SSH config 给复杂命令起别名

比如你经常连远程 CPA:

```sshconfig
Host cpa-server
    HostName your.server.com
    User ubuntu
    Port 22
    LocalForward 8317 127.0.0.1:8317
    ServerAliveInterval 30
    ServerAliveCountMax 3
```

以后只需要:

```bash
ssh -N cpa-server
```

就会自动建立:

```text
本机 8317 -> 远程 8317
```

这个比每次写一长串命令舒服很多。

---

## 9. `ssh -fN`, 后台建立隧道

普通隧道会占用终端:

```bash
ssh -N -L 8317:127.0.0.1:8317 user@server
```

想后台运行:

```bash
ssh -fN -L 8317:127.0.0.1:8317 user@server
```

参数含义:

```text
-f: 认证成功后转入后台
-N: 不执行远程命令, 只做隧道
```

查看:

```bash
ps aux | grep ssh
```

结束可以:

```bash
pkill -f '8317:127.0.0.1:8317'
```

更推荐后面配 `autossh`, 隧道断了自动重连。

---

## 10. `autossh`, 隧道断线自动重连

如果你真的要长期把远程 CPA 拉到本地, 可以用:

```bash
autossh -M 0 -N -L 8317:127.0.0.1:8317 user@server
```

配合:

```bash
ServerAliveInterval 30
ServerAliveCountMax 3
```

它可以在网络抖动后自动恢复。

适合:

```text
长期远程代理
长期远程数据库隧道
远程开发环境
```

---

## 11. `sshfs`, 把远程目录挂成本地目录

这个很爽。

比如把远程 `/opt/project` 挂到本机:

```bash
sshfs user@server:/opt/project ./remote_project
```

然后你本地就像操作普通目录一样操作远程文件。

卸载:

```bash
fusermount -u ./remote_project
```

WSL / Linux 下比较常用。Windows 也能用类似工具, 但配置会麻烦一点。

适合:

```text
临时查看远程源码
改远程配置
查日志
不用 scp 来回传
```

但不建议在高频编译目录上用, 性能会差。

---

## 12. Git 走 SSH

比如:

```bash
git clone git@github.com:user/repo.git
```

其实也是 SSH。

你可以在 `~/.ssh/config` 里给不同账号指定不同 key:

```sshconfig
Host github-work
    HostName github.com
    User git
    IdentityFile ~/.ssh/id_ed25519_work

Host github-personal
    HostName github.com
    User git
    IdentityFile ~/.ssh/id_ed25519_personal
```

然后:

```bash
git clone git@github-work:company/repo.git
git clone git@github-personal:me/repo.git
```

这对多 GitHub 账号很有用。

---

## 13. `ControlMaster`, 复用 SSH 连接, 提速很多

如果你频繁 ssh / scp / rsync 同一台机器, 每次都重新握手很慢。

可以在 `~/.ssh/config` 加:

```sshconfig
Host *
    ControlMaster auto
    ControlPath ~/.ssh/cm-%r@%h:%p
    ControlPersist 10m
```

效果是:

```text
第一次连接建立主连接
之后 10 分钟内再 ssh/scp/rsync, 直接复用连接
```

对部署脚本很有用, 明显减少等待。

---

## 14. `-t`, 强制分配 TTY

有些命令需要交互终端, 比如 `sudo`, `top`, `htop`, `menuconfig`。

```bash
ssh -t user@server 'sudo systemctl restart nginx'
```

如果不加 `-t`, 可能报:

```text
sudo: no tty present
```

连续跳板时有时要:

```bash
ssh -tt user@server 'sudo -i'
```

---

## 15. 远程抓日志, 本地实时看

比如:

```bash
ssh root@board 'tail -f /var/log/messages'
```

或者:

```bash
ssh root@board 'journalctl -u cpa -f'
```

还可以配合 `grep`:

```bash
ssh root@board 'journalctl -u cpa -f' | grep --line-buffered ERROR
```

嵌入式调试很常用。

---

## 16. 本地命令和远程命令管道组合

比如把远程日志拉回来压缩:

```bash
ssh user@server 'tar czf - /var/log/nginx' > nginx_logs.tar.gz
```

反过来, 本地打包直接传到远程解压:

```bash
tar czf - ./build | ssh user@server 'mkdir -p /tmp/build && tar xzf - -C /tmp/build'
```

这个很强, 不需要中间文件。

---

## 17. 用 SSH 当安全跳板访问远程 Docker

远程有 Docker, 不想开 Docker TCP 端口, 可以:

```bash
DOCKER_HOST=ssh://user@server docker ps
```

或者:

```bash
docker -H ssh://user@server ps
```

这样本机 Docker CLI 通过 SSH 操作远程 Docker daemon。

适合远程部署, 不用暴露 Docker API。

---

## 18. 用 SSH 远程调试嵌入式程序

你做嵌入式 Linux 的话, 常见组合是:

```bash
ssh root@board 'gdbserver :1234 /opt/app/EdgeVision'
```

然后本机:

```bash
aarch64-linux-gnu-gdb ./EdgeVision
```

在 gdb 里:

```gdb
target remote board-ip:1234
```

如果 `gdbserver` 端口不想暴露, 还能用 `ssh -L`:

```bash
ssh -N -L 1234:127.0.0.1:1234 root@board
```

然后本机 GDB 连:

```gdb
target remote 127.0.0.1:1234
```

这样调试端口也不用暴露。

---

## 19. 用 SSH 访问远程服务, 但远程服务不出公网

比如服务器上有管理面板, 数据库, Redis, Docker API, CPA, 都可以设计成:

```text
服务只监听 127.0.0.1
外部入口只有 SSH
需要时 ssh -L 临时打开
```

这个安全模型非常好记:

```text
公网只开 22
其他所有服务都藏在 localhost
需要哪个端口, 就用 SSH 隧道拉哪个端口
```

这其实是很多小型服务器最简单, 最安全的管理方式。

---

## 20. 最适合你当前 CPA 的组合

如果 CPA 部署在远程服务器:

远程配置:

```yaml
host: "127.0.0.1"
port: 8317
```

本机 `~/.ssh/config`:

```sshconfig
Host my-cpa
    HostName your.server.com
    User ubuntu
    Port 22
    LocalForward 8317 127.0.0.1:8317
    ServerAliveInterval 30
    ServerAliveCountMax 3
```

启动隧道:

```bash
ssh -N my-cpa
```

然后本机客户端统一用:

```text
http://127.0.0.1:8317
```

这样你得到的是:

```text
不暴露 CPA 公网端口
本机客户端无感访问
SSH 加密
断开 SSH 后入口消失
```

---

最值得记的三兄弟是:

```bash
ssh -L 本机端口:远程视角目标地址:目标端口 user@server
```

```text
把远程能访问的服务, 拉到本机
```

```bash
ssh -R 远程端口:本机视角目标地址:目标端口 user@server
```

```text
把本机服务, 暴露给远程
```

```bash
ssh -D 本机端口 user@server
```

```text
在本机开一个 SOCKS5 代理, 流量从远程出去
```

这三个理解了, SSH 的一大半“黑科技”就通了。

---

## 21. 进阶组合: `-J` + `-L` / `-R` / `-D`, 把跳板机也塞进隧道里

前面的 `-L`, `-R`, `-D` 都有一个默认前提:

```text
你可以直接 SSH 到目标服务器
```

但实际情况经常不是这样。

比如你遇到这种网络拓扑:

```text
本机电脑
  |
  | 无法直接访问
  v
VPS

本机电脑
  |
  | 可以 SSH
  v
阿里云服务器
  |
  | 可以访问
  v
VPS
```

这个时候阿里云服务器就天然变成了跳板机。`-J` 的作用就是把这条链路串起来:

```text
本机电脑 -> 阿里云服务器 -> VPS
```

所以 `-J` 不只是用来登录 shell, 它也可以和 `-L`, `-R`, `-D` 组合使用。

---

### 21.1 `-J + -L`: 把 VPS 上的服务拉到本机

假设 VPS 上有一个服务:

```text
http://64.188.24.207:6185/
```

但是你的本机访问不到这个地址, 阿里云服务器可以访问。

这个时候可以在本机执行:

```bash
ssh -N -L 16185:64.188.24.207:6185 user@aliyun-server
```

然后本机浏览器访问:

```text
http://127.0.0.1:16185/
```

实际链路是:

```text
本机 127.0.0.1:16185
    -> SSH 隧道
        -> 阿里云服务器
            -> 阿里云服务器访问 64.188.24.207:6185
```

这个写法不需要 SSH 登录 VPS, 它只要求:

```text
阿里云服务器能访问 64.188.24.207:6185
```

也就是说, 阿里云服务器只是帮你“代访问”这个 HTTP 服务。

---

如果 VPS 上的服务只监听自己的 `127.0.0.1:6185`, 外部访问不到, 但你可以通过阿里云 SSH 到 VPS, 那就用 `-J + -L`:

```bash
ssh -N -J user@aliyun-server -L 16185:127.0.0.1:6185 user@64.188.24.207
```

然后本机访问:

```text
http://127.0.0.1:16185/
```

实际链路是:

```text
本机 127.0.0.1:16185
    -> SSH 到阿里云服务器
        -> SSH 到 VPS
            -> VPS 自己访问 127.0.0.1:6185
```

这里最容易绕晕的点是:

```text
-L 后面的 127.0.0.1:6185 是从最终目标机 VPS 的视角看的,
不是本机, 也不是阿里云服务器。
```

所以这条命令的含义是:

```text
把 VPS 自己能访问到的 127.0.0.1:6185,
通过 阿里云跳板机,
拉到本机的 127.0.0.1:16185。
```

---

### 21.2 `-J + -R`: 把本机服务挂到 VPS 上

反过来, 如果你本机有一个服务:

```text
本机 127.0.0.1:3000
```

你想让 VPS 能访问它, 但是 VPS 不能主动连到你的本机。

可以在本机执行:

```bash
ssh -N -J user@aliyun-server -R 9000:127.0.0.1:3000 user@64.188.24.207
```

然后在 VPS 上访问:

```bash
curl http://127.0.0.1:9000
```

实际访问的是:

```text
你本机的 127.0.0.1:3000
```

链路是:

```text
VPS 127.0.0.1:9000
    -> SSH 反向隧道
        -> 阿里云服务器
            -> 本机 127.0.0.1:3000
```

这个场景很适合:

```text
本机开发了一个 Web 服务, 想让 VPS 临时访问
本机跑了一个 OAuth callback, 想让远程服务器回调
本机没有公网 IP, 但是可以主动 SSH 出去
```

注意: `-R` 默认通常只会让 VPS 自己访问 `127.0.0.1:9000`, 不会直接暴露到公网。

如果想让公网访问 VPS 的 `9000` 端口, 会涉及 `GatewayPorts`, 防火墙, 安全组, 不建议默认这样搞。

---

### 21.3 `-J + -D`: 本机开 SOCKS5, 让流量从 VPS 出去

如果你想让本机某些程序通过 VPS 出网, 可以用:

```bash
ssh -N -J user@aliyun-server -D 1080 user@64.188.24.207
```

然后本机会得到一个 SOCKS5 代理:

```text
127.0.0.1:1080
```

让浏览器, curl, git 或其他支持 SOCKS5 的程序走这个代理, 实际链路就是:

```text
本机程序
    -> 本机 SOCKS5 127.0.0.1:1080
        -> SSH 到阿里云服务器
            -> SSH 到 VPS
                -> VPS 出网
```

可以用这个测试出口 IP:

```bash
curl --socks5 127.0.0.1:1080 https://ipinfo.io/ip
```

如果看到的是 VPS 的出口 IP, 就说明链路通了。

这个玩法看起来像 VPN, 但严格说它不是完整 VPN, 而是 SOCKS5 代理。

区别是:

```text
SOCKS5:
只有支持代理的软件会走这个通道

VPN:
可以接管系统层面的路由, 让更多流量自动走隧道
```

所以 `ssh -D` 很适合临时使用, 例如浏览器, curl, git, 包管理器, 但如果要长期全局组网, 还是 WireGuard, Tailscale, ZeroTier 这类更适合。

---

### 21.4 把跳板关系写进 `~/.ssh/config`, 命令瞬间变短

如果每次都写:

```bash
ssh -N -J user@aliyun-server -L 16185:127.0.0.1:6185 user@64.188.24.207
```

会很难受。

可以写进 `~/.ssh/config`:

```sshconfig
Host aliyun
    HostName 阿里云服务器IP
    User user
    Port 22
    ServerAliveInterval 30
    ServerAliveCountMax 3

Host my-vps
    HostName 64.188.24.207
    User user
    Port 22
    ProxyJump aliyun
    ServerAliveInterval 30
    ServerAliveCountMax 3
```

之后登录 VPS 只需要:

```bash
ssh my-vps
```

拉取 VPS 上的服务到本机:

```bash
ssh -N -L 16185:127.0.0.1:6185 my-vps
```

把本机服务挂到 VPS:

```bash
ssh -N -R 9000:127.0.0.1:3000 my-vps
```

让本机通过 VPS 出网:

```bash
ssh -N -D 1080 my-vps
```

因为 `my-vps` 里面已经写了:

```sshconfig
ProxyJump aliyun
```

所以这些命令都会自动走:

```text
本机 -> 阿里云服务器 -> VPS
```

---

### 21.5 再进一步: 把端口转发也写进 SSH config

如果你经常要访问 VPS 上的 `6185` 服务, 可以直接写一个专用 Host:

```sshconfig
Host vps-web-6185
    HostName 64.188.24.207
    User user
    Port 22
    ProxyJump aliyun
    LocalForward 16185 127.0.0.1:6185
    ServerAliveInterval 30
    ServerAliveCountMax 3
```

以后只要执行:

```bash
ssh -N vps-web-6185
```

然后本机访问:

```text
http://127.0.0.1:16185/
```

如果想开 SOCKS5 代理, 也可以写:

```sshconfig
Host vps-socks
    HostName 64.188.24.207
    User user
    Port 22
    ProxyJump aliyun
    DynamicForward 1080
    ServerAliveInterval 30
    ServerAliveCountMax 3
```

启动:

```bash
ssh -N vps-socks
```

本机代理就是:

```text
SOCKS5 127.0.0.1:1080
```

---

### 21.6 这一套的本质

`-J + -L`:

```text
把 VPS 能访问的服务, 通过阿里云跳板机, 拉到本机
```

`-J + -R`:

```text
把本机能访问的服务, 通过阿里云跳板机, 挂到 VPS
```

`-J + -D`:

```text
本机开 SOCKS5, 通过阿里云跳板机, 从 VPS 出网
```

可以记成一句话:

```text
-J 负责解决“我怎么到达那台机器”,
-L / -R / -D 负责解决“端口和流量往哪个方向走”。
```

再强调一次边界:

```text
-J 不是魔法, 它要求跳板机真的能访问目标机。
-L 的目标地址从最终 SSH 目标机视角看。
-R 的目标地址从发起 SSH 命令的本机视角看。
-D 是 SOCKS5 代理, 不是完整 VPN。
```