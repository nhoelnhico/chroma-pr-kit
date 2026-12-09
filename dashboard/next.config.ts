import type { NextConfig } from 'next'

const config: NextConfig = {
  experimental: { serverActions: { bodySizeLimit: '3mb' } }, // CSV imports are capped at 2 MB in the action
}
export default config
