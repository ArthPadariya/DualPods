import type { Config } from 'tailwindcss'

export default {
  content: ['./src/renderer/**/*.{html,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'system-ui', 'sans-serif']
      },
      colors: {
        ink: '#0d1117',
        panel: 'rgba(255,255,255,0.12)',
        line: 'rgba(255,255,255,0.18)',
        cyan: '#42e8f4',
        mint: '#52f0b7',
        amber: '#ffc857',
        rose: '#ff6b8a'
      },
      boxShadow: {
        glass: '0 20px 80px rgba(0,0,0,0.32)'
      }
    }
  },
  plugins: []
} satisfies Config
