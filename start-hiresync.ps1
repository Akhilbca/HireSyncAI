Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$workspace = Split-Path -Parent $MyInvocation.MyCommand.Path
$frontend = Join-Path $workspace "frontend"
$backend = Join-Path $workspace "backend"

if (-not (Test-Path (Join-Path $frontend "package.json"))) {
    throw "Frontend package.json not found at $frontend"
}
if (-not (Test-Path (Join-Path $backend "package.json"))) {
    throw "Backend package.json not found at $backend"
}

if (-not (Test-Path (Join-Path $frontend "node_modules"))) {
    Write-Host "Installing frontend dependencies..."
    Push-Location $frontend
    try {
        npm install
    } finally {
        Pop-Location
    }
}

if (-not (Test-Path (Join-Path $backend "node_modules"))) {
    Write-Host "Installing backend dependencies..."
    Push-Location $backend
    try {
        npm install
    } finally {
        Pop-Location
    }

    $mysqlExe = "C:\wamp\bin\mysql\mysql5.5.8\bin\mysql.exe"
    $mysqldExe = "C:\wamp\bin\mysql\mysql5.5.8\bin\mysqld.exe"
    $mysqlIni = "C:\wamp\bin\mysql\mysql5.5.8\my.ini"

    if (-not (Test-NetConnection -ComputerName "127.0.0.1" -Port 3306 -InformationLevel Quiet)) {
        if (-not (Test-Path $mysqldExe)) {
            throw "WAMP MySQL executable not found at $mysqldExe"
        }
        Write-Host "Starting WAMP MySQL..."
        Start-Process -FilePath $mysqldExe -ArgumentList @(
            "--defaults-file=$mysqlIni",
            "--console"
        ) -WorkingDirectory (Split-Path -Parent $mysqldExe) -WindowStyle Hidden | Out-Null

        for ($attempt = 0; $attempt -lt 30; $attempt++) {
            if (Test-NetConnection -ComputerName "127.0.0.1" -Port 3306 -InformationLevel Quiet) {
                break
            }
            Start-Sleep -Seconds 1
        }
    }

    if (-not (Test-NetConnection -ComputerName "127.0.0.1" -Port 3306 -InformationLevel Quiet)) {
        throw "MySQL did not start on 127.0.0.1:3306"
    }

    if (Test-Path $mysqlExe) {
        & $mysqlExe --protocol=tcp -hlocalhost -P3306 -uroot -e "source $workspace/database/schema.sql"
        if ($LASTEXITCODE -ne 0) {
            throw "Failed to initialize the HireSync MySQL schema"
        }
    }
}

Write-Host "Starting HireSync backend on port 5000..."
Start-Process -FilePath "powershell.exe" -WorkingDirectory $backend -ArgumentList @(
    "-NoExit",
    "-Command",
    "Set-Location '$backend'; npm run dev"
) | Out-Null

Write-Host "Starting HireSync frontend on port 3000..."
Start-Process -FilePath "powershell.exe" -WorkingDirectory $frontend -ArgumentList @(
    "-NoExit",
    "-Command",
    "Set-Location '$frontend'; npm run dev"
) | Out-Null

Write-Host "Backend:  http://localhost:5000"
Write-Host "Frontend: http://localhost:3000"