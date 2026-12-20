const ELEMENT_NODE = 1

const VIDEO_SELECTOR =
  'video, [data-testid="videoPlayer"], [data-testid="videoComponent"]'

const PHOTO_CONTAINER_SELECTOR = [
  '[data-testid="tweetPhoto"]',
  '[data-testid="card.layoutLarge.media"]',
  '[data-testid="card.layoutSmall.media"]',
].join(', ')

const MODAL_PHOTO_SELECTOR =
  '[data-testid="swipe-to-dismiss"], [aria-modal="true"]'

const OVERLAY_CONTROL_SELECTOR =
  'button, [role="button"], [role="menuitem"], [role="menu"]'

const OVERLAY_LINK_SELECTOR = 'a, [role="link"]'

const MEDIA_IMAGE_HOSTS = new Set([
  'pbs.twimg.com',
  'ton.x.com',
  'ton.twitter.com',
])

export type ContextTargetDecision =
  | {
      kind: 'restore'
      source: 'photo-image' | 'photo-container' | 'modal-image'
    }
  | {
      kind: 'ignore'
      reason: 'non-element' | 'video' | 'interactive-control' | 'unrelated'
    }

function isElement(value: unknown): value is Element {
  return (
    typeof value === 'object' &&
    value !== null &&
    'nodeType' in value &&
    value.nodeType === ELEMENT_NODE &&
    'closest' in value &&
    typeof value.closest === 'function' &&
    'tagName' in value &&
    typeof value.tagName === 'string'
  )
}

function resolveElement(target: EventTarget | null): Element | null {
  if (isElement(target)) {
    return target
  }

  if (
    typeof target === 'object' &&
    target !== null &&
    'parentElement' in target &&
    isElement(target.parentElement)
  ) {
    return target.parentElement
  }

  return null
}

function isImgTag(element: Element): boolean {
  return element.tagName.toUpperCase() === 'IMG'
}

function readImageUrl(element: Element): string {
  if (
    'currentSrc' in element &&
    typeof element.currentSrc === 'string' &&
    element.currentSrc.length > 0
  ) {
    return element.currentSrc
  }

  const attribute = element.getAttribute('src')

  if (attribute !== null && attribute.length > 0) {
    return attribute
  }

  if ('src' in element && typeof element.src === 'string') {
    return element.src
  }

  return ''
}

function isMediaImageUrl(rawUrl: string): boolean {
  if (rawUrl.length === 0) {
    return false
  }

  try {
    const parsed = new URL(rawUrl, 'https://x.com')
    return MEDIA_IMAGE_HOSTS.has(parsed.hostname)
  } catch {
    return false
  }
}

function isPhotoImageElement(
  element: Element,
  photoContainer: Element | null
): boolean {
  if (!isImgTag(element)) {
    return false
  }

  if (photoContainer !== null) {
    return true
  }

  const imageUrl = readImageUrl(element)

  if (isMediaImageUrl(imageUrl)) {
    return true
  }

  return (
    element.closest(MODAL_PHOTO_SELECTOR) !== null &&
    imageUrl.startsWith('blob:')
  )
}

function isOverlayControl(
  element: Element,
  photoContainer: Element | null
): boolean {
  const control = element.closest(OVERLAY_CONTROL_SELECTOR)

  if (control !== null) {
    const wrapsPhotoContainer =
      photoContainer !== null && control.contains(photoContainer)
    const directlyTargetsPhotoImage = isPhotoImageElement(
      element,
      photoContainer
    )

    if (!wrapsPhotoContainer && !directlyTargetsPhotoImage) {
      return true
    }
  }

  if (photoContainer !== null) {
    const nestedLink = element.closest(OVERLAY_LINK_SELECTOR)

    if (
      nestedLink !== null &&
      photoContainer.contains(nestedLink) &&
      nestedLink.querySelector('img') === null
    ) {
      return true
    }
  }

  return false
}

function containerHasPhotoMedia(container: Element): boolean {
  return (
    container.querySelector('img, [style*="background-image"]') !== null ||
    container.matches('[style*="background-image"]')
  )
}

export function classifyContextTarget(
  target: EventTarget | null
): ContextTargetDecision {
  const element = resolveElement(target)

  if (element === null) {
    return { kind: 'ignore', reason: 'non-element' }
  }

  if (element.closest(VIDEO_SELECTOR) !== null) {
    return { kind: 'ignore', reason: 'video' }
  }

  const photoContainer = element.closest(PHOTO_CONTAINER_SELECTOR)

  if (isOverlayControl(element, photoContainer)) {
    return { kind: 'ignore', reason: 'interactive-control' }
  }

  if (isImgTag(element)) {
    if (!isPhotoImageElement(element, photoContainer)) {
      return { kind: 'ignore', reason: 'unrelated' }
    }

    if (element.closest(MODAL_PHOTO_SELECTOR) !== null) {
      return { kind: 'restore', source: 'modal-image' }
    }

    return { kind: 'restore', source: 'photo-image' }
  }

  if (photoContainer !== null && containerHasPhotoMedia(photoContainer)) {
    return { kind: 'restore', source: 'photo-container' }
  }

  return { kind: 'ignore', reason: 'unrelated' }
}
