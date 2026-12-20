import { classifyContextTarget } from './logic/classifyContextTarget'

export type MountPhotoContextMenuOptions = {
  target?: EventTarget
}

function primaryTargetOf(event: Event): EventTarget | null {
  if (typeof event.composedPath === 'function') {
    const path = event.composedPath()

    if (path.length > 0 && path[0] !== undefined) {
      return path[0]
    }
  }

  return event.target
}

export function mountPhotoContextMenu(
  options: MountPhotoContextMenuOptions = {}
): () => void {
  const target = options.target ?? window

  function handleContextMenu(event: Event): void {
    const decision = classifyContextTarget(primaryTargetOf(event))

    switch (decision.kind) {
      case 'restore': {
        event.stopImmediatePropagation()
        return
      }

      case 'ignore': {
        return
      }

      default: {
        const exhaustive: never = decision
        return exhaustive
      }
    }
  }

  target.addEventListener('contextmenu', handleContextMenu, { capture: true })

  return () => {
    target.removeEventListener('contextmenu', handleContextMenu, {
      capture: true,
    })
  }
}
