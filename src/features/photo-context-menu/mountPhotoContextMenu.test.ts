import { afterEach, describe, expect, test } from 'bun:test'
import { Window } from 'happy-dom'
import { mountPhotoContextMenu } from './mountPhotoContextMenu'

let activeWindow: Window | undefined

function setupPage(html: string): {
  window: Window
  document: Document
  reactRoot: Element
} {
  activeWindow = new Window({ url: 'https://x.com/home' })
  activeWindow.document.body.innerHTML = `<div id="react-root">${html}</div>`

  const reactRoot = activeWindow.document.querySelector('#react-root')

  if (reactRoot === null) {
    throw new Error('Expected #react-root in test fixture.')
  }

  return {
    window: activeWindow,
    document: activeWindow.document as unknown as Document,
    reactRoot: reactRoot as unknown as Element,
  }
}

function dispatchContextMenu(
  testWindow: Window,
  element: Element
): { defaultPrevented: boolean } {
  const event = new testWindow.MouseEvent('contextmenu', {
    bubbles: true,
    cancelable: true,
    composed: true,
    button: 2,
  })

  element.dispatchEvent(event as unknown as Event)

  return { defaultPrevented: event.defaultPrevented }
}

afterEach(async () => {
  if (activeWindow) {
    await activeWindow.happyDOM.close()
    activeWindow = undefined
  }
})

describe('mountPhotoContextMenu', () => {
  test('blocks page contextmenu handlers on tweet photos while keeping native menu enabled', () => {
    const {
      window: testWindow,
      document,
      reactRoot,
    } = setupPage(`
      <article data-testid="tweet">
        <a href="/user/status/1/photo/1">
          <div data-testid="tweetPhoto">
            <img alt="Image" src="https://pbs.twimg.com/media/abc.jpg" class="css-9pa8cd" />
          </div>
        </a>
      </article>
    `)

    const unmount = mountPhotoContextMenu({
      target: testWindow as unknown as EventTarget,
    })

    let reactHandlerCalls = 0
    let lateWindowCaptureCalls = 0

    testWindow.addEventListener(
      'contextmenu',
      (event) => {
        lateWindowCaptureCalls += 1
        event.preventDefault()
      },
      { capture: true }
    )

    reactRoot.addEventListener('contextmenu', (event) => {
      reactHandlerCalls += 1
      event.preventDefault()
    })

    const image = document.querySelector('img')

    if (image === null) {
      throw new Error('Expected image in test fixture.')
    }

    const result = dispatchContextMenu(testWindow, image)

    expect(result.defaultPrevented).toBe(false)
    expect(reactHandlerCalls).toBe(0)
    expect(lateWindowCaptureCalls).toBe(0)

    unmount()
  })

  test('does not interfere with page contextmenu handlers on non-photo targets or overlay controls', () => {
    const {
      window: testWindow,
      document,
      reactRoot,
    } = setupPage(`
      <article data-testid="tweet">
        <div data-testid="tweetText">Regular text</div>
        <div data-testid="tweetPhoto">
          <img alt="Image" src="https://pbs.twimg.com/media/abc.jpg" />
          <button type="button">ALT</button>
        </div>
        <div data-testid="videoPlayer">
          <video></video>
        </div>
      </article>
    `)

    const unmount = mountPhotoContextMenu({
      target: testWindow as unknown as EventTarget,
    })

    let reactHandlerCalls = 0

    reactRoot.addEventListener('contextmenu', (event) => {
      reactHandlerCalls += 1
      event.preventDefault()
    })

    const text = document.querySelector('[data-testid="tweetText"]')
    const altButton = document.querySelector('button')
    const video = document.querySelector('video')

    if (text === null || altButton === null || video === null) {
      throw new Error('Expected test elements.')
    }

    expect(dispatchContextMenu(testWindow, text).defaultPrevented).toBe(true)
    expect(dispatchContextMenu(testWindow, altButton).defaultPrevented).toBe(
      true
    )
    expect(dispatchContextMenu(testWindow, video).defaultPrevented).toBe(true)
    expect(reactHandlerCalls).toBe(3)

    unmount()
  })

  test('stops intercepting after unmount is called', () => {
    const {
      window: testWindow,
      document,
      reactRoot,
    } = setupPage(`
      <div data-testid="tweetPhoto">
        <img alt="Image" src="https://pbs.twimg.com/media/abc.jpg" />
      </div>
    `)

    const unmount = mountPhotoContextMenu({
      target: testWindow as unknown as EventTarget,
    })

    let reactHandlerCalls = 0

    reactRoot.addEventListener('contextmenu', (event) => {
      reactHandlerCalls += 1
      event.preventDefault()
    })

    const image = document.querySelector('img')

    if (image === null) {
      throw new Error('Expected image.')
    }

    expect(dispatchContextMenu(testWindow, image).defaultPrevented).toBe(false)
    expect(reactHandlerCalls).toBe(0)

    unmount()

    expect(dispatchContextMenu(testWindow, image).defaultPrevented).toBe(true)
    expect(reactHandlerCalls).toBe(1)
  })
})
