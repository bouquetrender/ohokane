import { useLayoutEffect, useState } from 'react'

export type Theme = 'system' | 'light' | 'dark'

function savedTheme(): Theme {
  try {
    const saved = localStorage.getItem('ohokane.theme')
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved
  } catch {
    // 存储不可用时仍允许在本次使用中切换主题。
  }
  return 'light'
}

export function useTheme() {
  const [theme, setTheme] = useState(savedTheme)

  useLayoutEffect(() => {
    const darkMode = window.matchMedia('(prefers-color-scheme: dark)')
    function apply() {
      const dark = theme === 'system' ? darkMode.matches : theme === 'dark'
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#181a1e' : '#ffffff')
    }
    apply()
    if (theme !== 'system') return
    darkMode.addEventListener('change', apply)
    return () => darkMode.removeEventListener('change', apply)
  }, [theme])

  function change(next: Theme) {
    setTheme(next)
    try {
      localStorage.setItem('ohokane.theme', next)
    } catch {
      // 保留当前页面的主题。
    }
  }

  return [theme, change] as const
}
