import type { ReactNode } from 'react'

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400'

interface ButtonProps {
  children: ReactNode
  onClick?: () => void
  type?: 'button' | 'submit'
  variant?: 'normal' | 'primary' | 'show'
  size?: 'small' | 'large'
  disabled?: boolean
  pressed?: boolean
  label?: string
}

const variants = {
  normal: 'bg-neutral-800 enabled:hover:bg-neutral-700',
  primary: 'bg-sky-700 text-white enabled:hover:bg-sky-600',
  show: 'bg-red-600 text-white enabled:hover:bg-red-500'
}

export function Button(props: ButtonProps) {
  const { children, onClick, type = 'button', variant = 'normal', size = 'small', disabled, pressed, label } = props
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={(event) => {
        // An accidental double-click must not put a second item on the wall.
        if (variant !== 'show' || event.detail < 2) onClick?.()
      }}
      aria-pressed={pressed}
      aria-label={label}
      className={`cursor-pointer rounded font-medium whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40 ${focus} ${
        size === 'large' ? 'min-w-28 px-5 py-3' : 'px-3 py-1.5 text-sm'
      } ${pressed ? 'bg-sky-900 text-sky-100 enabled:hover:bg-sky-800' : variants[variant]}`}
    >
      {children}
    </button>
  )
}

export const inputStyle = `rounded border border-neutral-600 bg-neutral-900 px-3 py-1.5 text-sm ${focus}`
