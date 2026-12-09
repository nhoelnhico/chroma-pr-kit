// Invoker Commands (command / commandfor) are Baseline 2025 but not yet in @types/react.
import 'react'
declare module 'react' {
  interface ButtonHTMLAttributes<T> {
    command?: 'show-modal' | 'close' | 'request-close' | 'show-popover' | 'hide-popover' | 'toggle-popover'
    commandfor?: string
  }
}
