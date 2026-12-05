/** Label + control + hint for controls a floating label can't wrap (Select, NumberStepper) or that need a placeholder and a multi-line hint. */
export function Field({ id, label, children, hint }: { id?: string; label: string; children: React.ReactNode; hint?: string }) {
  const cls = "text-sm leading-none font-medium select-none"
  return (
    <div className="space-y-1.5">
      {id ? <label htmlFor={id} className={cls}>{label}</label> : <p className={cls} aria-hidden>{label}</p>}
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}
