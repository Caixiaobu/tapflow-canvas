# TapFlow Canvas Source Handoff

This is a source-only copy made from:
C:\Users\Administrator\Documents\New project 6

Version: 1.0.44
Created: 2026-05-17 16:14:00

Excluded intentionally:
- node_modules
- dist and release build outputs
- .git history
- runtime/generated images and packaged installers
- real secret env files: .env and .tapflow-shared.env

Setup:
1. npm install
2. copy .env.example to .env and fill your own model proxy/API settings
3. npm run dev

Build shared installer:
npm run build
npx electron-builder --win --x64 --config electron-builder.shared.json --config.asar=false
