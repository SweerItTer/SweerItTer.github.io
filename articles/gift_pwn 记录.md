---
环境: Ubuntu 22.04.1 LTS (WLS2)
工具: pwndbg(GDB), IDA, pwn_tools(python3)
题目链接: [SWPUCTF 2021 新生赛 gift_pwn](https://www.nssctf.cn/problem/390)

---
# 记录第一次PWN的接触

> _**首先声明我是纯粹的渗透新手, 若是有不正确的, 请指正, 而非嘲讽或辱骂, 人人都有第一次**_

## 拿到题目

实际上, 当进入这个题目的时候, 没有任何的描述, 也没有说明
等于告诉我: 去自由探索吧小子

> ps.作为新手呢, 我不可能在什么都不知道的情况下可以完成这一次的自由探索
> 因此我必须非常诚实地告诉在读的各位, 我是先看了评论区大佬们的解题思路, 跟着复现, 才完成了任务
> 
> 如果有同时期的兄弟, 我在这里放一句话:
> "**无知而求知, 并非可耻, 这是学习的必然过程**"

根据题目提供的附件, 通过任意一个编辑器, 比如vscode, 打开看看
出现任意一个表述"此文件为二进制文件"的信息, 就表示, 相比第一题的py明文代码, 这一次的题目正式步入正题, 进入终端输入:

```bash
~$ file ./gift_pwn
./gift_pwn: ELF 64-bit LSB executable, x86-64, version 1 (SYSV), dynamically linked, interpreter /lib64/ld-linux-x86-64.so.2, for GNU/Linux 2.6.32, BuildID[sha1]=9671b6fc91bd7300442a2e8c2270070138e956b1, not stripped

~$ checksec ./gift_pwn
[*] '/home/mouj/gift_pwn'
    Arch:       amd64-64-little
    RELRO:      Partial RELRO
    Stack:      No canary found
    NX:         NX enabled
    PIE:        No PIE (0x400000)
    Stripped:   No
```

可以看到这是一个给x64 Linux的可执行程序
其中
- RELRO: Partial RELRO
	- 惰性加载GOT(理解为电话簿), C的标准函数地址在调用时才记录到GOT
- Stack: No canary found
	- 程序通过编译器编译后, 在函数入口处插入随机值(canary);
	- 函数返回前验证该值是否被篡改, 若检测到篡改, 则终止程序;
	- 这里是关闭的
- NX(No-Execute): NX enabled
	- NX开启时, 栈上的内容只能被当成数据, 反之则可以被当成代码执行;
	- 这里是开启的
- PIE(Position Independent Executables): No PIE (0x400000)
	- PIE效果是在使用 objdump、IDA 反汇编之后得到的的地址是用偏移表示的, 而不是绝对地址;
	- 这里是关闭的

基于这些分析就可以通过 objdump 或 IDA 分析函数地址了

>_关于IDA的下载和安装, 建议带上你的**沉浸式翻译插件**访问[hex-rays](https://my.hex-rays.com/dashboard/download-center/installers/release)完成下载, 不在这里展开_

## 逆向分析

打开IDA并且打开附件后, 我们双击`main`函数跳转到其所在位置, 因为是入门题, 所以非常简单, 逻辑上是直接调用到`vuln`函数, 随后返回0, 退出程序

![](https://i-blog.csdnimg.cn/direct/dd6d814eccf64c06ac7b6894a37a37fb.png)![在这里插入图片描述](https://i-blog.csdnimg.cn/direct/415bdaef9f9e4a4abf6e56beec89475b.png)


进入到`vuln`下可以看到函数在栈上申请了16字节的内存空间, 在IDA上还能看到右侧贴心的告诉你内存的相对范围是 `rsp+0h ~ rsp+10h`

![在这里插入图片描述](https://i-blog.csdnimg.cn/direct/eca995f3fe3749749e32bf700ac769ce.png)


而下一行的 `read`则是从`0`(标准输入)里读取了`0x64u`(100)字节数据到`buf`里

![在这里插入图片描述](https://i-blog.csdnimg.cn/direct/e8d8ae50ca4a4aa189f655097c8a3761.png)


所以我们只需要往标准输入流里写入16字节数据就可以填满`buf`空间, 再多写一点就会溢出(爆炸, 不是)

但是溢出, 溢出要到哪去? 溢出多少?

## system 调用

我们的目标是拿到`flag`, 这表示我们至少需要进入到shell才能看到flag的内容
通过`shift+F12`可以在字符串里找到`/bin/sh`和`system`, 可以快速定位可以看到这个是写死在程序里的, 其调用者为`gift`

![在这里插入图片描述](https://i-blog.csdnimg.cn/direct/d08b805f210c4a43a422023fae02417e.png)

![在这里插入图片描述](https://i-blog.csdnimg.cn/direct/cdca36b2478e4b5f909964fd8a21a1a9.png)

![在这里插入图片描述](https://i-blog.csdnimg.cn/direct/8f21c567f15f4b328571856abe2e4e50.png)


到此我们可以知道`gift`的地址为`4005B6`
## 调用链

知道了要去哪, 就清晰了调用链
我们需要在`main`函数进入到 `vuln` 函数时, 通过向标准流写入数据, 对`buf`造成栈溢出
	填满16个字节并且额外填充内容, 覆盖直到`main`调用`vuln`时的下一个地址
	也就是`400605`(见[逆向分析下的图片](##逆向分析))
然后将`400605`覆盖为`4005B6`

但是问题在于:

如何见数据写入到标准流? 
本题目给出了一个远程域名和端口
通过nc简单尝试连接
```bash
nc node7.anna.nssctf.cn 21343
```
什么也没有, 输入内容, 连敲回车均无反应
抱着试一试的心理:
```bash
mouj@MateBook:~$ nc node7.anna.nssctf.cn 21343
aaaabaaacaaadaaa
mouj@MateBook:~$ nc node7.anna.nssctf.cn 21343
nihao
mouj@MateBook:~$ nc node7.anna.nssctf.cn 21343
bibilabu
mouj@MateBook:~$
```
发现一个现象:
	我们输入内容后, 不管是什么, 都会直接退出
结合代码逻辑:
	接受标准输入流的内容, 然后写到buf, 一路返回, 直到main函数返回, 退出程序

基本上我们可以推测出个一二, 远程靶机在连接后会启动有溢出漏洞的程序(大概率)
为了验证, 我们不妨大胆去试
## pwndbg 调试

因为这个程序是在 x64 linux 上运行的, 因此不需要额外的虚拟机, 直接在本地跑gdb就可以完成调试

原版本的GDB无法看到堆栈的情况, 因此需要安装pwndbg插件, 安装方法很简单:
```bash
sudo apt update
sudo apt install gdb
git clone https://github.com/pwndbg/pwndbg.git --depth=1
cd pwndbg/
./setup.sh
```

通过`gdb ~/gift_pwn`进入到调试界面
运行`b main`给main函数打个断点
然后输入`r`运行
按`n`下一步, 当ip寄存器储存的地址是`call vuln`时, 按`s`步入
![在这里插入图片描述](https://i-blog.csdnimg.cn/direct/72826f89dc2d4b40933f22a441a0a094.png)

继续按`n`, 直到ip缓存到`call read@plt`时, 检查栈顶为`0x7fffffffe0e0`, 当前函数的局部rbp是`0x7fffffffe0f0`
![在这里插入图片描述](https://i-blog.csdnimg.cn/direct/db11f337c6434221a5a2c46f2014613e.png)


可以看到要做到溢出并且跳转到`gift`, 需要将`e0e0`, `e0e8`, `e0f0`的内容全部填充为无效数据, 这里其实不用计算, 因为我们知道这个函数就申请了一个栈变量, `0x10`的大小, 若是未来的题目有别的栈变量, 那就算一下就ok, 因为是在x86_64下, 所以栈地址是从高到低, 拿计算器算一下`e0f0-e0e0`, 为 `0x10`
![在这里插入图片描述](https://i-blog.csdnimg.cn/direct/f9339c435ef84e3e96cc05ee1a561b8f.png)


## payload

知道了填满需要`0x10`字节, 额外溢出`0x08`字节即可覆写跳转地址
既然已知目标跳转地址是`4005B6`
并且通过nc连接后的现象, 猜测可以将内容输入到标准输入内
就可以开始些脚本了

因为`pwn.send`函数也是将数据写到标准输入里, 因此脚本如下:

![在这里插入图片描述](https://i-blog.csdnimg.cn/direct/6a70de21bfba40c58baa74e67b60b857.png)

这里提供两种方法, 若是和我一样都是新手, 建议还是优先未注释的方法
自己找到`gift`的地址还是很有意义的

运行脚本:
![在这里插入图片描述](https://i-blog.csdnimg.cn/direct/4b6e4d9241cd45b6a10f803ea53d1fa4.png)


获取到 flag
## 写在末尾

如果对于寄存器, 汇编什么的不太清楚, 可以先看看相关的视频
另外, 我的一些前置知识来源于: https://www.bilibili.com/video/BV19VAUzUEL6/
感谢大佬的分享

若是本篇个人向笔记有什么不足或者不清晰的, 还请各位大佬指正, 也欢迎一起探讨
虽然这个题目非常非常简单且是一个老题目了, 但是复现, 在学习路上是很有意义的事情

我下一个目标是打算直接开始分析固件包, 尝试复现上面提到的这个美女up发现的漏洞
因为原理上都是分析二进制文件, 溢出栈变量, 覆写跳转地址完成flag夺取, 祝我在iot渗透的道路上越走越远吧, 今天可被浇了几桶冷水😓
