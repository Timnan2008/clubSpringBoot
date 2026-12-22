param([switch]$Stop, [switch]$NoDatabase, [Parameter(Position = 0)][string]$Action)

# -NoDatabase：不连接数据库启动，只适合看不需要查库的页面（例如 /download/desktop 客户端下载）。
# -File 方式下 "stop" 会落到 $Action 而不是 [switch]$Stop，这里一并识别，保证 "start-local-site.cmd stop" 真的能停。
if ($Action -match '(?i)^[-/]?stop$') { $Stop = $true }

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root
$port = 8088
$base = "http://127.0.0.1:$port/"
$jar = 'target\formal_club-0.0.1-SNAPSHOT.jar'
$log = 'local-site.log'
$errLog = 'local-site.err.log'

if ($Stop) {
  $stopped = 0
  Get-CimInstance Win32_Process -Filter "Name='java.exe'" |
    Where-Object { $_.CommandLine -match 'formal_club-0\.0\.1-SNAPSHOT\.jar' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; Write-Host "已停止本地网站 PID $($_.ProcessId)"; $stopped++ }
  if ($stopped -eq 0) { Write-Host '没有正在运行的本地网站。' }
  exit 0
}

function Test-Site {
  try { return (Invoke-WebRequest $base -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200 }
  catch { return $false }
}

function Show-Ready {
  Write-Host '[3/3] 已就绪'
  Write-Host "    首页:        $base"
  Write-Host "    客户端下载:  ${base}download/desktop"
  $exe = Get-ChildItem 'desktop\release\QingpuWFL-Club-Setup-*.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($exe) { Write-Host "    本地安装包:  desktop\release\$($exe.Name)" }
  else { Write-Host '    desktop\release 还没有安装包；放入 QingpuWFL-Club-Setup-<版本>.exe 或设置 CLUB_DESKTOP_INSTALLER' }
  Start-Process $base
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

try {
  if (-not (Get-Command java -ErrorAction SilentlyContinue)) {
    throw '没有找到 Java 21，请先安装 Java 21 并加入 PATH。'
  }

  Write-Host '[1/3] 检查 JAR ...'
  $jarFile = Get-Item $jar -ErrorAction SilentlyContinue
  $needBuild = -not $jarFile
  if (-not $needBuild) {
    $newest = Get-ChildItem 'src\main\java', 'src\main\resources', 'pom.xml' -Recurse -File -ErrorAction SilentlyContinue |
      Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($newest -and $newest.LastWriteTime -gt $jarFile.LastWriteTime) { $needBuild = $true }
  }
  if ($needBuild) {
    Write-Host '    源码比 JAR 新，执行 mvnw.cmd -DskipTests package ...'
    & cmd.exe /c 'mvnw.cmd -DskipTests package'
    if ($LASTEXITCODE -ne 0) { throw 'Maven 构建失败，请查看上面的日志。' }
  }
  if (-not (Test-Path $jar)) { throw "找不到 $jar" }

  Write-Host "[2/3] 启动本地网站（端口 $port）..."
  if (Test-Site) {
    Write-Host '    8088 上已经有本地网站在运行，直接使用它。'
    Show-Ready
    exit 0
  }

  $dbUrl = Get-DatasourceUrl
  if (-not $NoDatabase -and $dbUrl -and $dbUrl -match '^jdbc:(mysql|mariadb)://([^/:?]+)(?::(\d+))?') {
    $dbHost = $Matches[2]
    $dbPort = if ($Matches[3]) { [int]$Matches[3] } else { 3306 }
    $client = New-Object System.Net.Sockets.TcpClient
    $reachable = $false
    try {
      $reachable = $client.ConnectAsync($dbHost, $dbPort).Wait(3000) -and $client.Connected
    } catch { $reachable = $false } finally { $client.Close() }
    if (-not $reachable) {
      Write-Host ''
      Write-Host "数据库 ${dbHost}:$dbPort 连不上，Spring Boot 会启动失败（所以之前停在 2/3）。"
      Write-Host '本地跑网站需要先有一个能连上的 MySQL/MariaDB，三种方式任选：'
      Write-Host '  1) 设置环境变量 SPRING_DATASOURCE_URL、SPRING_DATASOURCE_USERNAME、SPRING_DATASOURCE_PASSWORD 后再运行本文件；'
      Write-Host '  2) 在项目根目录创建 secret.properties，写入自己的 spring.datasource.* 配置；'
      Write-Host '  3) 在本机安装 MySQL/MariaDB，建库并导入 database\schema.sql（应用是 ddl-auto=none，不会自动建表）。'
      Write-Host ''
      exit 1
    }
  }

  $javaArgs = @('-jar', $jar)
  if ($NoDatabase) {
    Write-Host '    按 -NoDatabase 启动：不连接数据库，只有不查库的页面（如客户端下载）可用。'
    $javaArgs += '--spring.datasource.hikari.initialization-fail-timeout=-1'
    $javaArgs += '--spring.datasource.hikari.minimum-idle=0'
    $javaArgs += '--spring.jpa.properties.hibernate.boot.allow_jdbc_metadata_access=false'
    $javaArgs += '--spring.jpa.database-platform=org.hibernate.dialect.MySQLDialect'
    $javaArgs += '--club.profile-retention.enabled=false'
    $javaArgs += '--club.teacher-day-gifts.distribute-on-startup=false'
  }

  Remove-Item $log, $errLog -ErrorAction SilentlyContinue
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
    exit 1
  }
  Show-Ready
  exit 0
} catch {
  Write-Host ''
  Write-Host $_.Exception.Message
  exit 1
}
