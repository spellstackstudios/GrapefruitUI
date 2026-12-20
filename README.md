# Grapefruit for Windows

Use Windows 10/11 x64 with Edge or Chrome, internet access and Windows App Installer (winget). Extract the ZIP into a permanent folder under your user account. Avoid network drives. Double-click Install-Grapefruit.bat. Setup installs missing Node.js LTS via winget and restores locked dependencies with install scripts disabled. Choose Y to install missing AI tools from Anthropic (winget), OpenAI and Google (npm), and the official PowerShell installers at https://x.ai/cli/install.ps1 and https://antigravity.google/cli/install.ps1. Review setup.ps1 before running. Vendor software may update separately.

Close and reopen Terminal. Right-click your project folder, open Terminal and type `grapefruit`. Keep the launcher open. Sign in to each tool with your own accounts. Access and pricing depend on your plans. No accounts or subscriptions are included. Only open trusted projects. Each agent can change files in the same directory. Broadcast sends your input to every active prompt.

Claude, Grok, Antigravity and Codex open by default. Add Gemini or PowerShell with New tab. Usage shows provider snapshots and estimated countdowns. Grok uses a separate hidden session. Claude gets a session-specific status line. Codex reads recent local shared limit snapshots. Missing or stale values are possible after model or account changes.

Close Grapefruit before updating. For a Git clone, run Update-Grapefruit.bat with Git installed. For ZIP installs, extract the new release over this folder and rerun Install-Grapefruit.bat. For diagnostics run grapefruit --check. If a CLI is missing, reopen setup or install that CLI separately. To uninstall remove this folder from your user PATH in Environment Variables and delete the folder. Separately installed tools remain.
