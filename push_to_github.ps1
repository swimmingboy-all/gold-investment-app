Write-Host "========================================================" -ForegroundColor Cyan
Write-Host " Gold Matrix - GitHub 원격 저장소 코드 푸시 (업로드)" -ForegroundColor Yellow
Write-Host " 대상: https://github.com/swimmingboy-all/gold-investment-app.git" -ForegroundColor Gray
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host ""

$workspace = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $workspace

Write-Host "[1/3] 변경 사항 스테이징 중..." -ForegroundColor Green
git add .

Write-Host "[2/3] 커밋 생성 중..." -ForegroundColor Green
git commit -m "update: Gold Matrix web application files" 2>$null

Write-Host "[3/3] 원격 자동 갱신 커밋 반영 후 GitHub로 푸시 중..." -ForegroundColor Green
git pull --rebase origin main
if ($LASTEXITCODE -ne 0) {
    Write-Host "원격 변경과 충돌이 발생했습니다. 충돌을 해결한 뒤 'git rebase --continue' 후 다시 실행하세요." -ForegroundColor Red
    Read-Host
    exit 1
}
git push -u origin main

Write-Host ""
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host " 처리가 완료되었습니다. 엔터를 누르면 종료됩니다." -ForegroundColor Yellow
Write-Host "========================================================" -ForegroundColor Cyan
Read-Host
