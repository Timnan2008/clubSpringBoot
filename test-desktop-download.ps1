param([switch]$Live, [switch]$KeepRunning)

# 本地验证「下载桌面客户端」修复（/download/desktop）。
# 默认只跑 DesktopDownloadControllerTest；加 -Live 再实际启动站点、用假安装包走一次真实 HTTP 下载。

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root
$port = 8088
$base = "http://127.0.0.1:$port/"
$jar = 'target\formal_club-0.0.1-SNAPSHOT.jar'
$log = 'desktop-download-test.log'
$errLog = 'desktop-download-test.err.log'
# 假安装包放在被 git 忽略的 desktop\.cache 里，版本号用 99.x，保证压过 desktop\release 里可能存在的真实安装包。
$fakeDir = 'desktop\.cache\download-test'
$fakeOld = 'QingpuWFL-Club-Setup-99.0.0.exe'
$fakeNew = 'QingpuWFL-Club-Setup-99.0.1.exe'

function Test-Site {
  try { return (Invoke-WebRequest $base -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200 }
  catch { return $false }
}

function Get-Header {
  param($Headers, [string]$Name)
  foreach ($key in $Headers.Keys) {
    if ($key -ieq $Name) { return $Headers[$key] }
  }
  return $null
}

function Get-Url {
  param([string]$Url)
  try {
    $response = Invoke-WebRequest $Url -UseBasicParsing -TimeoutSec 15
    # 下载安装包时 Content 是 byte[]，不解码正文，只取状态码、响应头和字节数。
    return @{ Status = [int]$response.StatusCode; Headers = $response.Headers; Body = ''; Length = $response.RawContentLength }
  } catch {
    $response = $_.Exception.Response
    if (-not $response) { throw }
    $headers = @{}
    $body = ''
    $status = 0
    # Windows PowerShell 5.1 抛错时正文通常已经在 ErrorDetails 里，此时响应流读不到内容。
    if ($_.ErrorDetails -and $_.ErrorDetails.Message) { $body = $_.ErrorDetails.Message }
    if ($response -is [System.Net.HttpWebResponse]) {
      foreach ($key in $response.Headers.AllKeys) { $headers[$key] = $response.Headers[$key] }
      if (-not $body) {
        $stream = $response.GetResponseStream()
        if ($stream) {
          $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::UTF8)
          $body = $reader.ReadToEnd()
          $reader.Close()
        }
      }
      $status = [int]$response.StatusCode
    } else {
      foreach ($key in $response.Headers.Keys) { $headers[$key] = ($response.Headers[$key] -join ', ') }
      if ($_.ErrorDetails) { $body = $_.ErrorDetails.Message }
      $status = [int]$response.StatusCode
    }
    return @{ Status = $status; Headers = $headers; Body = $body; Length = $body.Length }
  }
}

function Get-DatasourceUrl {
  if ($env:SPRING_DATASOURCE_URL) { return $env:SPRING_DATASOURCE_URL }
  foreach ($file in @('secret.properties', 'src\main\resources\application.properties')) {
    if (-not (Test-Path $file)) { continue }
    $line = Get-Content $file -Encoding UTF8 |
      Where-Object { $_ -match '^\s*spring\.datasource\.url\s*=' } |
      Select-Object -Last 1
    if ($line) { return ($line -split '=', 2)[1].Trim() }
  }
  return $null
}

function Build-Jar {
  Write-Host '    执行 mvnw.cmd -DskipTests package ...'
  & cmd.exe /c 'mvnw.cmd -DskipTests package'
  if ($LASTEXITCODE -ne 0) { throw 'Maven 构建失败，请查看上面的输出。' }
  if (-not (Test-Path $jar)) { throw "找不到 $jar" }
}

try {
  if (-not (Get-Command java -ErrorAction SilentlyContinue)) {
    throw '没有找到 Java 21，请先安装 Java 21 并加入 PATH。'
  }

  Write-Host '[1/2] 运行下载接口单元测试 DesktopDownloadControllerTest ...'
  & cmd.exe /c 'mvnw.cmd -Dtest=DesktopDownloadControllerTest test'
  if ($LASTEXITCODE -ne 0) { throw '单元测试没有通过，请查看上面的 Maven 输出。' }
  Write-Host '    单元测试通过：选最新版本、旧文件名回退、显式文件优先、相对路径默认值、缺包说明页。'

  if (-not $Live) {
    Write-Host ''
    Write-Host '完成（只跑了单元测试）。要再实际启动站点下载一次，运行： test-desktop-download.cmd -Live'
    exit 0
  }

  Write-Host '[2/2] 启动本地网站并实际请求 /download/desktop ...'

  if (Test-Site) {
    throw "8088 上已经有本地网站在运行；请先执行 start-local-site.cmd stop，再做实机验证。"
  }

  $dbUrl = Get-DatasourceUrl
  $javaArgs = @('-jar', $jar)
  if ($dbUrl -and $dbUrl -match '^jdbc:(mysql|mariadb)://([^/:?]+)(?::(\d+))?') {
    $dbHost = $Matches[2]
    $dbPort = if ($Matches[3]) { [int]$Matches[3] } else { 3306 }
    $client = New-Object System.Net.Sockets.TcpClient
    $reachable = $false
    try {
      $reachable = $client.ConnectAsync($dbHost, $dbPort).Wait(3000) -and $client.Connected
    } catch { $reachable = $false } finally { $client.Close() }
    if (-not $reachable) {
      # 下载接口不查数据库：数据库连不上时让 Hibernate 跳过 JDBC 元数据，连接池也不在启动时连库。
      $javaArgs += '--spring.datasource.hikari.initialization-fail-timeout=-1'
      $javaArgs += '--spring.datasource.hikari.minimum-idle=0'
      $javaArgs += '--spring.jpa.properties.hibernate.boot.allow_jdbc_metadata_access=false'
      $javaArgs += '--spring.jpa.database-platform=org.hibernate.dialect.MySQLDialect'
      $javaArgs += '--club.profile-retention.enabled=false'
      $javaArgs += '--club.teacher-day-gifts.distribute-on-startup=false'
      Write-Host "    数据库 ${dbHost}:$dbPort 连不上，按「不连数据库」启动来验证下载接口。"
    }
  }

  if (-not (Test-Path $jar)) {
    Write-Host '    缺少 JAR，先构建 ...'
    Build-Jar
  } else {
    $jarFile = Get-Item $jar
    $newest = Get-ChildItem 'src\main\java', 'src\main\resources', 'pom.xml' -Recurse -File -ErrorAction SilentlyContinue |
      Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($newest -and $newest.LastWriteTime -gt $jarFile.LastWriteTime) {
      Write-Host '    源码比 JAR 新，先构建 ...'
      Build-Jar
    }
  }

  New-Item -ItemType Directory -Force -Path $fakeDir | Out-Null
  Get-ChildItem $fakeDir -File -ErrorAction SilentlyContinue | Remove-Item -Force
  [System.IO.File]::WriteAllText((Join-Path $fakeDir $fakeOld), 'old')
  [System.IO.File]::WriteAllText((Join-Path $fakeDir $fakeNew), 'newer')
  [System.IO.File]::WriteAllText((Join-Path $fakeDir 'notes.txt'), 'ignored')

  Remove-Item $log, $errLog -ErrorAction SilentlyContinue
  $previous = $env:CLUB_DESKTOP_INSTALLER
  $env:CLUB_DESKTOP_INSTALLER = Join-Path $root $fakeDir
  try {
    Start-Process -FilePath (Get-Command java).Source -ArgumentList $javaArgs `
      -WorkingDirectory $root -RedirectStandardOutput (Join-Path $root $log) `
      -RedirectStandardError (Join-Path $root $errLog) -WindowStyle Hidden | Out-Null

    $started = $false
    for ($i = 0; $i -lt 60; $i++) {
      if (Test-Site) { $started = $true; break }
      if ((Test-Path $log) -and (Select-String -Path $log -Pattern 'Application run failed|APPLICATION FAILED TO START|Communications link failure' -Quiet -ErrorAction SilentlyContinue)) { break }
      Start-Sleep -Seconds 1
    }
    if (-not $started) {
      Write-Host ''
      Write-Host "本地网站没有在 $port 端口起来。$log 末尾："
      if (Test-Path $log) { Get-Content $log -Tail 25 | ForEach-Object { Write-Host "    $_" } }
      if (Test-Path $errLog) { Get-Content $errLog -Tail 10 | ForEach-Object { Write-Host "    $_" } }
      throw '实机验证失败：网站没有启动。'
    }

    $url = "${base}download/desktop"
    $found = Get-Url $url
    if ($found.Status -ne 200) { throw "/download/desktop 应返回 200，实际 $($found.Status)。" }
    $disposition = Get-Header $found.Headers 'Content-Disposition'
    if (-not $disposition -or $disposition -notlike "*$fakeNew*") {
      throw "下载文件名应是 $fakeNew，实际 Content-Disposition：$disposition"
    }
    $type = Get-Header $found.Headers 'Content-Type'
    if ($type -notlike 'application/octet-stream*') {
      throw "下载的 Content-Type 应是 application/octet-stream，实际：$type"
    }
    if ($found.Length -ne 5) {
      throw "下载到的应是版本更新的假安装包（5 字节），实际长度 $($found.Length)。"
    }
    Write-Host "    200，下载到最新的 $fakeNew（5 字节；没选 $fakeOld 的 3 字节，也没选 notes.txt）。"

    Get-ChildItem $fakeDir -File -ErrorAction SilentlyContinue | Remove-Item -Force
    $realInstallers = @(Get-ChildItem 'desktop\release\QingpuWFL-Club-Setup-*.exe' -ErrorAction SilentlyContinue)
    if ($realInstallers.Count -gt 0) {
      Write-Host '    desktop\release 里有真实安装包，跳过「暂无安装包」分支的实机检查（由单元测试覆盖）。'
    } else {
      $missing = Get-Url $url
      if ($missing.Status -ne 404) { throw "没有安装包时应返回 404 说明页，实际 $($missing.Status)。" }
      if ("$($missing.Body)" -notlike '*桌面客户端安装包暂未发布*') {
        throw '没有安装包时返回的不是「桌面客户端安装包暂未发布」说明页。'
      }
      Write-Host '    没有安装包时返回 404 + 「桌面客户端安装包暂未发布」说明页。'
    }
  } finally {
    if (-not $KeepRunning) {
      # java.exe 会另起一个跑 JVM 的子进程，只停 Start-Process 拿到的那个 PID 会留下站点继续占用 8088。
      Get-CimInstance Win32_Process -Filter "Name='java.exe'" |
        Where-Object { $_.CommandLine -and $_.CommandLine -match 'formal_club-0\.0\.1-SNAPSHOT\.jar' } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    }
    if ($null -eq $previous) { Remove-Item Env:CLUB_DESKTOP_INSTALLER -ErrorAction SilentlyContinue }
    else { $env:CLUB_DESKTOP_INSTALLER = $previous }
    Get-ChildItem $fakeDir -File -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
    Remove-Item $fakeDir -Force -ErrorAction SilentlyContinue
  }

  Write-Host ''
  if ($KeepRunning) {
    Write-Host "完成。站点还在 ${base} 运行（用的是假安装包目录），用完执行 start-local-site.cmd stop 停掉。"
  } else {
    Write-Host '完成。实机验证通过。'
  }
  exit 0
} catch {
  Write-Host ''
  Write-Host $_.Exception.Message
  exit 1
}
