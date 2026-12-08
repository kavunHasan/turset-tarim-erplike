# Türset Gübre - yeni bilgisayar kurulumu
# Çalıştırmak için PowerShell'e yapıştır:
#   irm https://raw.githubusercontent.com/kavunHasan/turset-tarim-erplike/main/kurulum.ps1 | iex

$ErrorActionPreference = "Stop"
$hedef = Join-Path $HOME "Desktop\turset"

function Test-Komut($ad) { [bool](Get-Command $ad -ErrorAction SilentlyContinue) }
function Yenile-Path {
  $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" +
              [Environment]::GetEnvironmentVariable("Path", "User")
}

Write-Host "`n== 1/4 Git ==" -ForegroundColor Green
if (Test-Komut git) { Write-Host "Git zaten kurulu." }
else { winget install --id Git.Git -e --accept-source-agreements --accept-package-agreements; Yenile-Path }

Write-Host "`n== 2/4 Python ==" -ForegroundColor Green
$pyVar = (Test-Komut python) -and ((& python --version 2>&1) -match "Python 3")
if ($pyVar) { Write-Host "Python zaten kurulu." }
else { winget install --id Python.Python.3.12 -e --accept-source-agreements --accept-package-agreements; Yenile-Path }

Write-Host "`n== 3/4 Proje ==" -ForegroundColor Green
if (Test-Path (Join-Path $hedef ".git")) {
  Write-Host "Proje zaten var, güncelleniyor: $hedef"
  git -C $hedef pull
} else {
  git clone https://github.com/kavunHasan/turset-tarim-erplike.git $hedef
}
if (-not (git config --global user.name)) { git config --global user.name "hasankavun07" }

Write-Host "`n== 4/4 Bitti ==" -ForegroundColor Green
Write-Host "Proje klasörü: $hedef"
Write-Host "Claude uygulamasında Code > Yeni oturum > klasör olarak 'Desktop\turset' seç."
Write-Host "Yerel önizleme: http://localhost:5178/?demo (sunucu açılıyor, kapatmak için Ctrl+C)`n"
Start-Process "http://localhost:5178/?demo"
python -m http.server 5178 --directory (Join-Path $hedef "app")
