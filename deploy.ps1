<#
  deploy.ps1 — manually commit and push the repo to GitHub.

  Usage:
    .\deploy.ps1                          # review changes, confirm, commit with an
                                           # auto-generated message, then push
    .\deploy.ps1 -Message "Fix search bug"
    .\deploy.ps1 -Force                   # skip the confirmation prompt

  Pushing to origin/main is enough to deploy the web app: the GitHub Actions
  workflow at .github/workflows/deploy-pages.yml automatically republishes the
  site to GitHub Pages on every push to main that touches an app file.

  Only files Git already tracks are staged. A new file has to be added by name
  first (git add <file>), so nothing internal is published by accident.
#>

param(
  [string]$Message,
  [switch]$Force
)

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $repoRoot

Write-Output "== SLR Harvester deploy =="
Write-Output "Repo: $repoRoot"

if (-not (Test-Path -LiteralPath (Join-Path $repoRoot '.git'))) {
  throw "Not a git repository: $repoRoot"
}

$branch = (git rev-parse --abbrev-ref HEAD).Trim()
Write-Output "Branch: $branch"
Write-Output ""

Write-Output "Fetching origin..."
git fetch origin --quiet

$untracked = git ls-files --others --exclude-standard
if ($untracked) {
  Write-Output "New files, NOT included (add them by name with: git add <file>):"
  $untracked | ForEach-Object { Write-Output "  $_" }
  Write-Output ""
}

$status = (git status --short --untracked-files=no) -join "`n"
if ([string]::IsNullOrWhiteSpace($status)) {
  Write-Output "Nothing to commit - working tree is clean."
} else {
  Write-Output "Changes to be committed:"
  Write-Output $status
  Write-Output ""

  if (-not $Force) {
    $confirm = Read-Host "Stage and commit all of the above? (y/N)"
    if ($confirm -ne 'y' -and $confirm -ne 'Y') {
      Write-Output "Aborted - nothing committed or pushed."
      exit 0
    }
  }

  git add -u

  if (-not $Message) {
    $Message = "Deploy: $(Get-Date -Format 'yyyy-MM-dd HH:mm')"
  }

  git commit -m $Message
  Write-Output ""
}

$ahead = (git rev-list --count "origin/$branch..$branch" 2>$null)
if ([string]::IsNullOrWhiteSpace($ahead) -or $ahead -eq '0') {
  Write-Output "Already up to date with origin/$branch - nothing to push."
  exit 0
}

Write-Output "Pushing $ahead commit(s) to origin/$branch..."
git push origin $branch

Write-Output ""
Write-Output "Done. If an app file changed, GitHub Pages redeploys automatically."
