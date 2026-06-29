# WSL NFS 服务暴露给板端挂载方案总结

## 1. 背景与目标

目标是在 WSL 中开启 NFS 服务，将目录：

```bash
/home/mouj/Projects/merge_stream_demo/out
```

导出给板端挂载到：

```bash
/etc/config/mnt/nfs
```

板端用于动态加载程序到内存运行。

当前环境中，板端不支持 NFSv4：

```bash
mount: mounting ... failed: Protocol not supported
```

因此最终采用：

- NFSv3
- TCP
- 固定 `mountd` 端口为 `20048`
- NFS 主端口 `2049`
- rpcbind 端口 `111`
- Windows `netsh interface portproxy` 做 TCP 端口转发
- Windows 防火墙放行对应端口

---

## 2. 最终端口规划

| 服务 | 协议 | 端口 | 说明 |
|---|---:|---:|---|
| rpcbind / portmapper | TCP | 111 | NFSv3 查询 RPC 服务 |
| rpcbind / portmapper | UDP | 111 | 放行备用；portproxy 不转 UDP |
| nfsd | TCP | 2049 | NFS 主服务端口 |
| nfsd | UDP | 2049 | 放行备用；portproxy 不转 UDP |
| mountd | TCP | 20048 | NFSv3 mountd，已固定 |
| mountd | UDP | 20048 | 放行备用；portproxy 不转 UDP |

> 注意：`netsh interface portproxy` 只支持 TCP，不支持 UDP。因此板端挂载时必须强制使用 TCP。

---

## 3. WSL 侧配置

### 3.1 安装 NFS 服务

Ubuntu / Debian WSL：

```bash
sudo apt update
sudo apt install -y nfs-kernel-server rpcbind
```

---

### 3.2 配置导出目录

编辑 `/etc/exports`：

```bash
sudo vim /etc/exports
```

添加：

```text
/home/mouj/Projects/merge_stream_demo/out *(rw,sync,no_subtree_check,no_root_squash,insecure)
```

参数说明：

| 参数 | 说明 |
|---|---|
| `rw` | 允许读写 |
| `sync` | 同步写入，稳定性更好 |
| `no_subtree_check` | 避免子目录检查带来的兼容问题 |
| `no_root_squash` | 板端 root 访问时不映射为 nobody |
| `insecure` | 允许客户端使用大于 1024 的源端口，嵌入式设备常用 |

重新加载导出配置：

```bash
sudo exportfs -ra
sudo exportfs -v
```

---

### 3.3 固定 mountd 端口为 20048

编辑 `/etc/nfs.conf`：

```bash
sudo vim /etc/nfs.conf
```

加入或修改：

```ini
[mountd]
port=20048
```

---

### 3.4 启动或重启 NFS 服务

如果 WSL 开启了 systemd：

```bash
sudo systemctl restart rpcbind
sudo systemctl restart nfs-server
```

如果服务名是 `nfs-kernel-server`：

```bash
sudo systemctl restart nfs-kernel-server
```

如果没有 systemd：

```bash
sudo service rpcbind restart
sudo service nfs-kernel-server restart
```

---

### 3.5 验证 WSL NFS 监听状态

查看监听端口：

```bash
sudo ss -lntup | grep -E '2049|111|20048'
```

查看 RPC 注册信息：

```bash
rpcinfo -p | grep -E 'mountd|nfs|portmapper'
```

期望看到类似：

```text
100000    4   tcp    111  portmapper
100000    3   tcp    111  portmapper
100000    2   tcp    111  portmapper
100005    1   tcp  20048  mountd
100005    2   tcp  20048  mountd
100005    3   tcp  20048  mountd
100003    3   tcp   2049  nfs
100003    4   tcp   2049  nfs
```

确认导出目录：

```bash
sudo exportfs -v
```

---

## 4. Windows 侧配置

### 4.1 查看当前 portproxy

PowerShell 管理员执行：

```powershell
netsh interface portproxy show all
```

当前最终配置应类似：

```text
侦听 ipv4:                 连接到 ipv4:

地址            端口        地址            端口
--------------- ----------  --------------- ----------
0.0.0.0         443         192.168.1.194    443
0.0.0.0         2049        192.168.1.194    2049
0.0.0.0         111         192.168.1.194    111
0.0.0.0         20048       192.168.1.194    20048
```

其中 `192.168.1.194` 是 WSL 中承载 NFS 服务的 IP。

---

### 4.2 添加 portproxy 转发

PowerShell 管理员执行：

```powershell
netsh interface portproxy add v4tov4 listenaddress=0.0.0.0 listenport=111 connectaddress=192.168.1.194 connectport=111
netsh interface portproxy add v4tov4 listenaddress=0.0.0.0 listenport=2049 connectaddress=192.168.1.194 connectport=2049
netsh interface portproxy add v4tov4 listenaddress=0.0.0.0 listenport=20048 connectaddress=192.168.1.194 connectport=20048
```

如果之前已经存在对应规则，可以先删除再添加，避免指向旧 IP：

```powershell
netsh interface portproxy delete v4tov4 listenaddress=0.0.0.0 listenport=111
netsh interface portproxy delete v4tov4 listenaddress=0.0.0.0 listenport=2049
netsh interface portproxy delete v4tov4 listenaddress=0.0.0.0 listenport=20048
```

再重新添加：

```powershell
netsh interface portproxy add v4tov4 listenaddress=0.0.0.0 listenport=111 connectaddress=192.168.1.194 connectport=111
netsh interface portproxy add v4tov4 listenaddress=0.0.0.0 listenport=2049 connectaddress=192.168.1.194 connectport=2049
netsh interface portproxy add v4tov4 listenaddress=0.0.0.0 listenport=20048 connectaddress=192.168.1.194 connectport=20048
```

---

### 4.3 Windows 防火墙放行规则

PowerShell 管理员执行：

```powershell
New-NetFirewallRule -DisplayName "NFS 2049 TCP" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 2049
New-NetFirewallRule -DisplayName "NFS 2049 UDP" -Direction Inbound -Action Allow -Protocol UDP -LocalPort 2049

New-NetFirewallRule -DisplayName "RPC 111 TCP" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 111
New-NetFirewallRule -DisplayName "RPC 111 UDP" -Direction Inbound -Action Allow -Protocol UDP -LocalPort 111

New-NetFirewallRule -DisplayName "NFS mountd 20048 TCP" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 20048
New-NetFirewallRule -DisplayName "NFS mountd 20048 UDP" -Direction Inbound -Action Allow -Protocol UDP -LocalPort 20048
```

查看规则：

```powershell
Get-NetFirewallRule -DisplayName "NFS 2049 TCP","NFS 2049 UDP","RPC 111 TCP","RPC 111 UDP","NFS mountd 20048 TCP","NFS mountd 20048 UDP"
```

---

## 5. 板端挂载命令

### 5.1 创建挂载目录

```sh
mkdir -p /etc/config/mnt/nfs
```

---

### 5.2 NFSv3 TCP 挂载

```sh
mount -t nfs -o vers=3,tcp,nolock,mountproto=tcp,mountport=20048,port=2049 10.0.0.1:/home/mouj/Projects /etc/config/mnt/nfs
```

如果 BusyBox mount 对部分参数不兼容，可以尝试简化：

```sh
mount -t nfs -o vers=3,tcp,nolock,mountport=20048 10.0.0.1:/home/mouj/Projects /etc/config/mnt/nfs
```

或者：

```sh
mount -o vers=3,tcp,nolock,mountport=20048 10.0.0.1:/home/mouj/Projects /etc/config/mnt/nfs
```

---

### 5.3 验证挂载结果

板端执行：

```sh
mount | grep nfs
df -h
ls -lah /etc/config/mnt/nfs
```

写入测试：

```sh
touch /etc/config/mnt/nfs/test_from_board
ls -lah /etc/config/mnt/nfs/test_from_board
```

WSL 中确认：

```bash
ls -lah /home/mouj/Projects/merge_stream_demo/out/test_from_board
```

---

## 6. 排查命令

### 6.1 板端网络连通性

```sh
ping 10.0.0.1
```

测试端口：

```sh
telnet 10.0.0.1 111
telnet 10.0.0.1 2049
telnet 10.0.0.1 20048
```

如果没有 `telnet`，尝试：

```sh
nc -vz 10.0.0.1 111
nc -vz 10.0.0.1 2049
nc -vz 10.0.0.1 20048
```

---

### 6.2 WSL 抓包

查看板端是否访问到 WSL：

```bash
sudo tcpdump -ni any host <板端IP> and \( port 111 or port 2049 or port 20048 \)
```

如果抓不到包，说明问题在板端到 Windows/WSL 的网络路径。

如果能看到 SYN 但无响应，重点检查 Windows 防火墙、portproxy、WSL 服务监听。

---

### 6.3 WSL 服务状态

```bash
sudo systemctl status rpcbind
sudo systemctl status nfs-server
```

或者：

```bash
sudo systemctl status nfs-kernel-server
```

无 systemd 时：

```bash
sudo service rpcbind status
sudo service nfs-kernel-server status
```

---

### 6.4 查看 WSL IP

```bash
ifconfig
```

或者：

```bash
ip addr
```

确认 `portproxy` 中的 `connectaddress` 是否仍然是当前 WSL IP。

如果 WSL IP 变化，需要更新 Windows portproxy。

---

## 7. 常见问题

### 7.1 `Protocol not supported`

示例：

```text
mount failed: Protocol not supported
```

原因：板端不支持 NFSv4。

解决：使用 NFSv3：

```sh
mount -t nfs -o vers=3,tcp,nolock,mountproto=tcp,mountport=20048,port=2049 192.168.1.194:/home/mouj/Projects /etc/config/mnt/nfs
```

---

### 7.2 `Operation timed out`

常见原因：

1. `mountd` 端口未固定，板端连错端口。
2. Windows 只转发了 `2049`，没有转发 `111` 和 `20048`。
3. Windows 防火墙未放行。
4. 板端没有强制 TCP，尝试使用 UDP。
5. WSL IP 变了，portproxy 仍指向旧 IP。
6. 板端到 Windows/WSL 网络不通。

检查顺序：

```bash
rpcinfo -p | grep -E 'mountd|nfs|portmapper'
```

```powershell
netsh interface portproxy show all
```

```bash
sudo tcpdump -ni any host <板端IP> and \( port 111 or port 2049 or port 20048 \)
```

---

## 8. 关闭 / 回滚方案

### 8.1 板端卸载 NFS

```sh
umount /etc/config/mnt/nfs
```

如果提示 busy：

```sh
fuser -m /etc/config/mnt/nfs
```

查看占用进程后停止对应进程，或者使用懒卸载：

```sh
umount -l /etc/config/mnt/nfs
```

---

### 8.2 Windows 删除 portproxy 转发

PowerShell 管理员执行：

```powershell
netsh interface portproxy delete v4tov4 listenaddress=0.0.0.0 listenport=111
netsh interface portproxy delete v4tov4 listenaddress=0.0.0.0 listenport=2049
netsh interface portproxy delete v4tov4 listenaddress=0.0.0.0 listenport=20048
```

如果也要删除 443 转发：

```powershell
netsh interface portproxy delete v4tov4 listenaddress=0.0.0.0 listenport=443
```

确认删除结果：

```powershell
netsh interface portproxy show all
```

如果要一次性清空所有 portproxy：

```powershell
netsh interface portproxy reset
```

> 注意：`reset` 会清空所有 portproxy 规则，不只 NFS 相关规则。

---

### 8.3 Windows 删除防火墙规则

PowerShell 管理员执行：

```powershell
Remove-NetFirewallRule -DisplayName "NFS 2049 TCP"
Remove-NetFirewallRule -DisplayName "NFS 2049 UDP"
Remove-NetFirewallRule -DisplayName "RPC 111 TCP"
Remove-NetFirewallRule -DisplayName "RPC 111 UDP"
Remove-NetFirewallRule -DisplayName "NFS mountd 20048 TCP"
Remove-NetFirewallRule -DisplayName "NFS mountd 20048 UDP"
```

如果只是临时禁用，而不是删除：

```powershell
Disable-NetFirewallRule -DisplayName "NFS 2049 TCP"
Disable-NetFirewallRule -DisplayName "NFS 2049 UDP"
Disable-NetFirewallRule -DisplayName "RPC 111 TCP"
Disable-NetFirewallRule -DisplayName "RPC 111 UDP"
Disable-NetFirewallRule -DisplayName "NFS mountd 20048 TCP"
Disable-NetFirewallRule -DisplayName "NFS mountd 20048 UDP"
```

重新启用：

```powershell
Enable-NetFirewallRule -DisplayName "NFS 2049 TCP"
Enable-NetFirewallRule -DisplayName "NFS 2049 UDP"
Enable-NetFirewallRule -DisplayName "RPC 111 TCP"
Enable-NetFirewallRule -DisplayName "RPC 111 UDP"
Enable-NetFirewallRule -DisplayName "NFS mountd 20048 TCP"
Enable-NetFirewallRule -DisplayName "NFS mountd 20048 UDP"
```

---

### 8.4 WSL 停止 NFS 服务

systemd 环境：

```bash
sudo systemctl stop nfs-server
sudo systemctl stop rpcbind
```

如果服务名是 `nfs-kernel-server`：

```bash
sudo systemctl stop nfs-kernel-server
sudo systemctl stop rpcbind
```

无 systemd 环境：

```bash
sudo service nfs-kernel-server stop
sudo service rpcbind stop
```

禁止开机自启：

```bash
sudo systemctl disable nfs-server
sudo systemctl disable rpcbind
```

或：

```bash
sudo systemctl disable nfs-kernel-server
sudo systemctl disable rpcbind
```

---

### 8.5 WSL 取消导出目录

编辑 `/etc/exports`：

```bash
sudo vim /etc/exports
```

删除或注释这一行：

```text
/home/mouj/Projects/merge_stream_demo/out *(rw,sync,no_subtree_check,no_root_squash,insecure)
```

重新加载：

```bash
sudo exportfs -ra
sudo exportfs -v
```

如果需要立刻取消所有导出：

```bash
sudo exportfs -ua
```

---

### 8.6 取消固定 mountd 端口

编辑：

```bash
sudo vim /etc/nfs.conf
```

删除或注释：

```ini
[mountd]
port=20048
```

重启服务：

```bash
sudo systemctl restart nfs-server
```

或：

```bash
sudo systemctl restart nfs-kernel-server
```

确认：

```bash
rpcinfo -p | grep mountd
```

---

## 9. 一键化参考脚本

### 9.1 WSL 开启 NFS 配置脚本

> 执行前请确认导出目录路径正确。

```bash
sudo apt update
sudo apt install -y nfs-kernel-server rpcbind

sudo mkdir -p /home/mouj/Projects/merge_stream_demo/out

grep -q "/home/mouj/Projects/merge_stream_demo/out" /etc/exports || \
echo "/home/mouj/Projects/merge_stream_demo/out *(rw,sync,no_subtree_check,no_root_squash,insecure)" | sudo tee -a /etc/exports

sudo mkdir -p /etc/nfs.conf.d
cat <<'EOF' | sudo tee /etc/nfs.conf.d/mountd-port.conf
[mountd]
port=20048
EOF

sudo exportfs -ra

sudo systemctl restart rpcbind || sudo service rpcbind restart
sudo systemctl restart nfs-server || sudo systemctl restart nfs-kernel-server || sudo service nfs-kernel-server restart

rpcinfo -p | grep -E 'mountd|nfs|portmapper'
sudo exportfs -v
```

---

### 9.2 Windows 开启转发和防火墙脚本

> PowerShell 管理员执行。请将 `192.168.1.194` 替换为当前 WSL NFS 服务 IP。

```powershell
$WslIp = "192.168.1.194"

netsh interface portproxy delete v4tov4 listenaddress=0.0.0.0 listenport=111
netsh interface portproxy delete v4tov4 listenaddress=0.0.0.0 listenport=2049
netsh interface portproxy delete v4tov4 listenaddress=0.0.0.0 listenport=20048

netsh interface portproxy add v4tov4 listenaddress=0.0.0.0 listenport=111 connectaddress=$WslIp connectport=111
netsh interface portproxy add v4tov4 listenaddress=0.0.0.0 listenport=2049 connectaddress=$WslIp connectport=2049
netsh interface portproxy add v4tov4 listenaddress=0.0.0.0 listenport=20048 connectaddress=$WslIp connectport=20048

New-NetFirewallRule -DisplayName "NFS 2049 TCP" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 2049
New-NetFirewallRule -DisplayName "NFS 2049 UDP" -Direction Inbound -Action Allow -Protocol UDP -LocalPort 2049
New-NetFirewallRule -DisplayName "RPC 111 TCP" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 111
New-NetFirewallRule -DisplayName "RPC 111 UDP" -Direction Inbound -Action Allow -Protocol UDP -LocalPort 111
New-NetFirewallRule -DisplayName "NFS mountd 20048 TCP" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 20048
New-NetFirewallRule -DisplayName "NFS mountd 20048 UDP" -Direction Inbound -Action Allow -Protocol UDP -LocalPort 20048

netsh interface portproxy show all
```

---

### 9.3 Windows 关闭转发和防火墙脚本

> PowerShell 管理员执行。

```powershell
netsh interface portproxy delete v4tov4 listenaddress=0.0.0.0 listenport=111
netsh interface portproxy delete v4tov4 listenaddress=0.0.0.0 listenport=2049
netsh interface portproxy delete v4tov4 listenaddress=0.0.0.0 listenport=20048

Remove-NetFirewallRule -DisplayName "NFS 2049 TCP" -ErrorAction SilentlyContinue
Remove-NetFirewallRule -DisplayName "NFS 2049 UDP" -ErrorAction SilentlyContinue
Remove-NetFirewallRule -DisplayName "RPC 111 TCP" -ErrorAction SilentlyContinue
Remove-NetFirewallRule -DisplayName "RPC 111 UDP" -ErrorAction SilentlyContinue
Remove-NetFirewallRule -DisplayName "NFS mountd 20048 TCP" -ErrorAction SilentlyContinue
Remove-NetFirewallRule -DisplayName "NFS mountd 20048 UDP" -ErrorAction SilentlyContinue

netsh interface portproxy show all
```

---

## 10. 当前最终确认状态

当前成功状态应满足：

Windows：

```powershell
netsh interface portproxy show all
```

包含：

```text
0.0.0.0         2049        192.168.1.194    2049
0.0.0.0         111         192.168.1.194    111
0.0.0.0         20048       192.168.1.194    20048
```

WSL：

```bash
rpcinfo -p | grep -E 'mountd|nfs|portmapper'
```

包含：

```text
100000    2/3/4   tcp    111    portmapper
100005    1/2/3   tcp  20048    mountd
100003    3       tcp   2049    nfs
```

板端：

```sh
mount -t nfs -o vers=3,tcp,nolock,mountproto=tcp,mountport=20048,port=2049 10.0.0.1:/home/mouj/Projects/merge_stream_demo/out /etc/config/mnt/nfs
```

