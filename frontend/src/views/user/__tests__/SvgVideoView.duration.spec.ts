import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { demoFilm } from '@/components/svgVideo/demo'
import { generateFilm } from '@/api/svgVideo'
import { filmPlayer } from '@/components/svgVideo/player'
import SvgVideoView from '../SvgVideoView.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<main><slot /></main>' } }))
vi.mock('react-dom/client', () => ({ createRoot: () => ({ render: vi.fn(), unmount: vi.fn() }) }))
vi.mock('@/components/svgVideo/player', () => ({ filmPlayer: vi.fn() }))
vi.mock('@/components/svgVideo/SvgFilm', () => ({ SvgFilm: vi.fn(), videoConfig: { fps: 24 } }))
vi.mock('@/api/keys', () => ({ keysAPI: { list: async () => ({
  pages: 1, items: [{ id: 1, key: 'test-key', status: 'active' }]
}) } }))
vi.mock('@/api/svgVideo', () => ({ listVideoModels: async () => ['chat'], generateFilm: vi.fn(), InvalidFilmError: class extends Error {} }))

it('validates typed durations, applies presets and previews the submitted duration', async () => {
  vi.mocked(generateFilm).mockResolvedValue(demoFilm)
  const view = mount(SvgVideoView, { global: { stubs: { RouterLink: true } } })
  try {
    await flushPromises()
    await view.get('textarea').setValue('Animate the sky')
    const duration = view.get<HTMLInputElement>('input[type="number"]')
    const submit = view.get<HTMLButtonElement>('button[type="submit"]')
    expect(duration.element.value).toBe('6')
    for (const value of ['', '0', '1.5', '61']) {
      await duration.setValue(value)
      expect(submit.element.disabled).toBe(true)
      await view.get('form').trigger('submit')
      expect(generateFilm).not.toHaveBeenCalled()
    }
    await view.get('input[type="number"] + button').trigger('click')
    expect(duration.element.value).toBe('4')
    for (const value of [1, 23, 60]) {
      await duration.setValue(String(value))
      expect(submit.element.disabled).toBe(false)
      await view.get('form').trigger('submit')
      await flushPromises()
      expect(generateFilm).toHaveBeenLastCalledWith('test-key', 'chat', 'Animate the sky', value, expect.anything(), undefined)
      expect(filmPlayer).toHaveBeenLastCalledWith(demoFilm, value)
    }
  } finally {
    view.unmount()
  }
})

it('covers the preview until generation settles and restores it on a failed task', async () => {
  let fail!: (error: Error) => void
  vi.mocked(generateFilm).mockReturnValueOnce(new Promise((_, reject) => { fail = reject }))
  const view = mount(SvgVideoView, { global: { stubs: { RouterLink: true } } })
  try {
    await flushPromises()
    await view.get('textarea').setValue('Animate')
    await view.get('form').trigger('submit')
    expect(view.get('section [role="status"]').text()).toBe('svgVideo.generating')
    expect(view.get('section [aria-busy="true"]').exists()).toBe(true)
    fail(new Error('Model unavailable'))
    await flushPromises()
    expect(view.find('section [role="status"]').exists()).toBe(false)
    expect(view.get('[role="alert"]').text()).toBe('Model unavailable')
  } finally {
    view.unmount()
  }
})
