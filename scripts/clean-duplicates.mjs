import { readFileSync, writeFileSync } from 'fs'

const path = 'src/App.jsx'
let content = readFileSync(path, 'utf8')

// Functions from useWorkspace hook need their old definitions removed
const functionBlocks = [
  { name: 'loadWorkspaceBackups', pattern: /  const loadWorkspaceBackups = async \(\) => \{[\s\S]*?  \}, \[\]\)\n/ },
  { name: 'createManualBackup', pattern: /  const createManualBackup = async \(\) => \{[\s\S]*?  \}, \[setCollabStatus\]\)\n/ },
  { name: 'restoreWorkspaceBackupFile', pattern: /  const restoreWorkspaceBackupFile = async \(backup\) => \{[\s\S]*?  \}, \[.*?\]\)\n/ },
  { name: 'deleteWorkspaceBackupFile', pattern: /  const deleteWorkspaceBackupFile = async \(backup\) => \{[\s\S]*?  \}, \[\]\)\n/ },
]

for (const { name, pattern } of functionBlocks) {
  const before = content.length
  content = content.replace(pattern, '')
  if (content.length < before) {
    console.log(`Removed: ${name} (${before - content.length} chars)`)
  } else {
    console.log(`NOT FOUND: ${name}`)
  }
}

writeFileSync(path, content, 'utf8')
console.log(`\nDone. Final size: ${content.length} chars`)
