$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$envPath = Join-Path $root '.env'
if (!(Test-Path $envPath)) {
    $names = 'MYSQL_ROOT_PASSWORD','IDENTITY_DB_PASSWORD','STORE_DB_PASSWORD','PAYMENTS_DB_PASSWORD','BANK_DB_PASSWORD','RABBITMQ_PASSWORD'
    $lines = foreach ($name in $names) {
        $bytes = New-Object byte[] 32
        $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
        $secret = [BitConverter]::ToString($bytes).Replace('-','').ToLowerInvariant()
        "$name=$secret"
    }
    [IO.File]::WriteAllLines($envPath, $lines, [Text.UTF8Encoding]::new($false))
    Write-Host 'Credenciales locales creadas en .env (excluido de Git).'
} else {
    Write-Host '.env ya existe; se conservan sus credenciales.'
}
Push-Location $root
try {
    foreach ($service in @('payments','rabbitmq')) {
        if (!(Test-Path (Join-Path $root "infra/tls/$service-generated"))) {
            & pwsh -NoProfile -File (Join-Path $PSScriptRoot "create-$service-keys.ps1")
            if ($LASTEXITCODE -ne 0) { throw "No se pudieron preparar certificados de $service." }
        }
    }
    node (Join-Path $PSScriptRoot 'setup-finance.cjs')
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar configuración financiera.' }
    docker compose config --quiet
    if ($LASTEXITCODE -ne 0) { throw 'Configuración Compose inválida.' }
    Write-Host 'Configuración Compose válida.'
} finally { Pop-Location }
