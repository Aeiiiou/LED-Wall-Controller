import type { ReactNode } from 'react'

export const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400'

interface ButtonProps {
  children: ReactNode
  onClick?: () => void
  type?: 'button' | 'submit'
  variant?: 'normal' | 'primary' | 'show' | 'show-next'
  size?: 'icon' | 'small' | 'large' | 'huge'
  disabled?: boolean
  pressed?: boolean
  label?: string
}

const variants = {
  normal: 'border-line bg-raised enabled:hover:border-slate-500 enabled:hover:bg-slate-700/60',
  primary: 'border-transparent bg-accent text-white enabled:hover:brightness-115',
  show: 'border-transparent bg-live text-white enabled:hover:brightness-115',
  'show-next': 'border-live bg-live/15 text-white enabled:hover:bg-live/35'
}

const sizes = {
  icon: 'h-7 w-7 shrink-0 text-sm',
  small: 'px-3 py-1.5 text-sm font-medium',
  large: 'min-w-28 px-5 py-2.5 font-semibold',
  huge: 'w-full px-2 py-7 text-xl font-bold'
}

export function Button(props: ButtonProps) {
  const { children, onClick, type = 'button', variant = 'normal', size = 'small', disabled, pressed, label } = props
  const puts = variant === 'show' || variant === 'show-next'
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={(event) => {
        // An accidental double-click must not put a second item on the wall.
        if (!puts || event.detail < 2) onClick?.()
      }}
      aria-pressed={pressed}
      aria-label={label}
      className={`cursor-pointer rounded-lg border whitespace-nowrap transition disabled:cursor-not-allowed disabled:opacity-35 ${focusRing} ${sizes[size]} ${
        pressed ? 'border-accent bg-accent/25 text-white' : variants[variant]
      }`}
    >
      {children}
    </button>
  )
}

export const inputStyle = `rounded-lg border border-line bg-canvas px-3 py-1.5 text-sm ${focusRing}`
