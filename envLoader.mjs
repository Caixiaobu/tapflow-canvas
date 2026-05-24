import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * Load environment variables from one or more .env files into process.env.
 *
 * By default only sets keys that are not already present in process.env
 * (existing env vars take precedence over .env files).
 *
 * @param {Object} options
 * @param {string[]} [options.files=[]] - Absolute paths to .env files to load, in order.
 * @param {boolean} [options.override=false] - If true, .env values override existing process.env.
 * @returns {string[]} Paths of files that were successfully loaded.
 */
export function loadEnvFiles({ files = [], override = false } = {}) {
  const loaded = []

  for (const envFile of files) {
    if (!envFile || !existsSync(envFile)) continue

    const lines = readFileSync(envFile, 'utf8').split(/\r?\n/)
    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue

      const [rawKey, ...valueParts] = trimmed.split('=')
      const key = rawKey.replace(/^﻿/, '')
      const value = valueParts.join('=').trim().replace(/^['"]|['"]$/g, '')

      if (key && (override || !process.env[key])) {
        process.env[key] = value
      }
    }

    loaded.push(envFile)
  }

  return loaded
}

/**
 * Resolve the canonical .env file paths used across the project:
 * (1) TAPFLOW_ENV_FILE if set, (2) TAPFLOW_DATA_DIR/.env, (3) <projectRoot>/.env.
 *
 * @param {string} projectRoot - Typically `fileURLToPath(new URL('.', import.meta.url))`.
 * @returns {string[]}
 */
export function resolveProjectEnvFiles(projectRoot) {
  return [
    process.env.TAPFLOW_ENV_FILE,
    process.env.TAPFLOW_DATA_DIR ? new URL('.env', `file://${process.env.TAPFLOW_DATA_DIR}/`).pathname : '',
    new URL('./.env', `file://${projectRoot}/`).pathname,
  ].filter(Boolean)
}
