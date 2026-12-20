import { afterEach, describe, expect, test } from 'bun:test'
import { Window } from 'happy-dom'
import { classifyContextTarget } from './classifyContextTarget'

let activeWindow: Window | undefined

function createDom(html: string, url = 'https://x.com/home'): Document {
  activeWindow = new Window({ url })
  activeWindow.document.body.innerHTML = html
  return activeWindow.document as unknown as Document
}

afterEach(async () => {
  if (activeWindow) {
    await activeWindow.happyDOM.close()
    activeWindow = undefined
  }
})

describe('classifyContextTarget', () => {
  test('restores native menu for an img inside tweetPhoto', () => {
    const document = createDom(`
      <article data-testid="tweet">
        <a href="/user/status/1/photo/1">
          <div data-testid="tweetPhoto">
            <div style="background-image: url('https://pbs.twimg.com/media/abc.jpg')"></div>
            <img alt="Image" src="https://pbs.twimg.com/media/abc.jpg" class="css-9pa8cd" />
          </div>
        </a>
      </article>
    `)

    const image = document.querySelector('img')
    expect(classifyContextTarget(image)).toEqual({
      kind: 'restore',
      source: 'photo-image',
    })
  })

  test('restores native menu for a non-interactive background wrapper inside tweetPhoto', () => {
    const document = createDom(`
      <div data-testid="tweetPhoto">
        <div class="bg" style="background-image: url('https://pbs.twimg.com/media/abc.jpg')"></div>
        <img alt="Image" src="https://pbs.twimg.com/media/abc.jpg" class="css-9pa8cd" />
      </div>
    `)

    const bg = document.querySelector('.bg')
    expect(classifyContextTarget(bg)).toEqual({
      kind: 'restore',
      source: 'photo-container',
    })
  })

  test('restores native menu for a lightbox modal photo image', () => {
    const document = createDom(`
      <div aria-modal="true" role="dialog">
        <div data-testid="swipe-to-dismiss">
          <img alt="Image" src="https://pbs.twimg.com/media/full.jpg?name=large" />
        </div>
      </div>
    `)

    const image = document.querySelector('img')
    expect(classifyContextTarget(image)).toEqual({
      kind: 'restore',
      source: 'modal-image',
    })
  })

  test('restores native menu for DM photos hosted on ton.x.com or ton.twitter.com', () => {
    const document = createDom(`
      <div data-testid="messageEntry">
        <img alt="DM photo" src="https://ton.x.com/i/ton/data/dm/123/photo.jpg" />
      </div>
    `)

    const image = document.querySelector('img')
    expect(classifyContextTarget(image)).toEqual({
      kind: 'restore',
      source: 'photo-image',
    })
  })

  test('restores native menu for card media photos', () => {
    const document = createDom(`
      <div data-testid="card.layoutLarge.media">
        <img alt="Card preview" src="https://pbs.twimg.com/card_img/123/photo?format=jpg" />
      </div>
    `)

    const image = document.querySelector('img')
    expect(classifyContextTarget(image)).toEqual({
      kind: 'restore',
      source: 'photo-image',
    })
  })

  test('restores native menu when a photo container is wrapped in a role=button lightbox trigger', () => {
    const document = createDom(`
      <div role="button" tabindex="0">
        <div data-testid="tweetPhoto">
          <img alt="Image" src="https://pbs.twimg.com/media/abc.jpg" />
        </div>
      </div>
    `)

    const image = document.querySelector('img')
    expect(classifyContextTarget(image)).toEqual({
      kind: 'restore',
      source: 'photo-image',
    })
  })

  test('ignores overlay controls inside tweetPhoto such as ALT and Grok buttons', () => {
    const document = createDom(`
      <div data-testid="tweetPhoto">
        <img alt="Image" src="https://pbs.twimg.com/media/abc.jpg" />
        <button type="button" aria-label="Image description"><span>ALT</span></button>
        <div role="button" aria-label="Edit with Grok"><svg></svg></div>
        <a href="/i/media/tag" class="tag-badge"><span>Tagged</span></a>
      </div>
    `)

    const altSpan = document.querySelector('button span')
    const grokSvg = document.querySelector('[role="button"] svg')
    const tagLinkSpan = document.querySelector('a.tag-badge span')

    expect(classifyContextTarget(altSpan)).toEqual({
      kind: 'ignore',
      reason: 'interactive-control',
    })
    expect(classifyContextTarget(grokSvg)).toEqual({
      kind: 'ignore',
      reason: 'interactive-control',
    })
    expect(classifyContextTarget(tagLinkSpan)).toEqual({
      kind: 'ignore',
      reason: 'interactive-control',
    })
  })

  test('ignores video players and video poster thumbnails', () => {
    const document = createDom(`
      <div data-testid="videoPlayer">
        <div data-testid="videoComponent">
          <video poster="https://pbs.twimg.com/ext_tw_video_thumb/1/img/a.jpg"></video>
          <img src="https://pbs.twimg.com/ext_tw_video_thumb/1/img/a.jpg" />
        </div>
      </div>
    `)

    expect(classifyContextTarget(document.querySelector('video'))).toEqual({
      kind: 'ignore',
      reason: 'video',
    })
    expect(classifyContextTarget(document.querySelector('img'))).toEqual({
      kind: 'ignore',
      reason: 'video',
    })
  })

  test('ignores Twemoji images, regular tweet text, and non-element targets', () => {
    const document = createDom(`
      <article data-testid="tweet">
        <div data-testid="tweetText">
          Hello world
          <img alt="🔥" src="https://abs-0.twimg.com/emoji/v2/svg/1f525.svg" />
        </div>
        <a href="/someone">Profile link</a>
      </article>
    `)

    const emoji = document.querySelector('img')
    const textNode = document.querySelector(
      '[data-testid="tweetText"]'
    )?.firstChild
    const link = document.querySelector('a')

    expect(classifyContextTarget(emoji)).toEqual({
      kind: 'ignore',
      reason: 'unrelated',
    })
    expect(classifyContextTarget(textNode ?? null)).toEqual({
      kind: 'ignore',
      reason: 'unrelated',
    })
    expect(classifyContextTarget(link)).toEqual({
      kind: 'ignore',
      reason: 'unrelated',
    })
    expect(classifyContextTarget(null)).toEqual({
      kind: 'ignore',
      reason: 'non-element',
    })
  })

  test('rejects spoofed hostnames in query parameters on unrelated images', () => {
    const document = createDom(`
      <img src="https://example.com/pixel.png?ref=pbs.twimg.com/media/1" />
    `)

    expect(classifyContextTarget(document.querySelector('img'))).toEqual({
      kind: 'ignore',
      reason: 'unrelated',
    })
  })

  test('ignores text inside an account button with an avatar while restoring on the avatar img itself', () => {
    const document = createDom(`
      <button type="button" data-testid="SideNav_AccountSwitcher_Button">
        <img alt="Avatar" src="https://pbs.twimg.com/profile_images/1/avatar.jpg" />
        <span class="handle">@zheckan</span>
      </button>
    `)

    expect(classifyContextTarget(document.querySelector('.handle'))).toEqual({
      kind: 'ignore',
      reason: 'interactive-control',
    })
    expect(classifyContextTarget(document.querySelector('img'))).toEqual({
      kind: 'restore',
      source: 'photo-image',
    })
  })

  test('ignores an empty tweetPhoto placeholder with no image media', () => {
    const document = createDom(`
      <div data-testid="tweetPhoto">
        <div class="placeholder">Loading...</div>
      </div>
    `)

    expect(
      classifyContextTarget(document.querySelector('.placeholder'))
    ).toEqual({
      kind: 'ignore',
      reason: 'unrelated',
    })
  })

  test('restores native menu for blob preview images inside tweetPhoto or a modal', () => {
    const document = createDom(`
      <div data-testid="tweetPhoto">
        <img class="composer" src="blob:https://x.com/1234-5678" />
      </div>
      <div aria-modal="true">
        <img class="lightbox" src="blob:https://x.com/9999-0000" />
      </div>
    `)

    expect(classifyContextTarget(document.querySelector('.composer'))).toEqual({
      kind: 'restore',
      source: 'photo-image',
    })
    expect(classifyContextTarget(document.querySelector('.lightbox'))).toEqual({
      kind: 'restore',
      source: 'modal-image',
    })
  })
})
