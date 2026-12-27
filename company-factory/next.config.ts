import type { NextConfig } from 'next'

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  agentRules: false, // CLAUDE.md is written by hand
  // The parent repo has its own lockfiles, so pin the root to this folder.
  turbopack: { root: import.meta.dirname },
}

export default config
