import { Kbd, KbdGroup } from "@/components/ui/kbd"

export type Shortcut = { keys: string[]; label: string }

// The keyboard help. Every shortcut in the app is listed here.
export function ShortcutList({ shortcuts }: { shortcuts: Shortcut[] }) {
  return (
    <dl
      data-slot="shortcut-list"
      className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-2"
    >
      {shortcuts.map(({ keys, label }) => (
        <div key={label} className="contents">
          <dt>{label}</dt>
          <dd>
            <KbdGroup>
              {keys.map((key) => (
                <Kbd key={key} className="font-mono">
                  {key}
                </Kbd>
              ))}
            </KbdGroup>
          </dd>
        </div>
      ))}
    </dl>
  )
}
