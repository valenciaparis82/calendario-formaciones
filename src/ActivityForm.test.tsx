// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ActivityForm } from './App'
import { type Activity } from './lib/activities'
import { activitiesRepository } from './lib/data'

vi.mock('./lib/data', () => ({
  activitiesRepository: {
    create: vi.fn(), update: vi.fn(), createSeries: vi.fn(), updateSeries: vi.fn(),
    saveOccurrence: vi.fn(), getSeries: vi.fn(),
  },
  errorMessage: (error: Error) => error.message,
  isConfigured: false,
  supabase: null,
}))

const existing: Activity = {
  id: 'one', created_at: '2026-11-01T00:00:00Z', activity_date: '2026-11-25',
  start_time: '09:00:00', end_time: '10:00:00', title: 'Formación',
  description: null, link: 'https://example.com', color: 'aqua',
}

function open(editing: Activity | null = null) {
  const onSaved = vi.fn()
  render(<ActivityForm date="2026-11-25" editing={editing} onClose={vi.fn()} onSaved={onSaved} />)
  return onSaved
}

function save() {
  fireEvent.click(screen.getByRole('button', { name: /guardar cambios|crear actividad/i }))
}

function setTime(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(new RegExp(label, 'i')), { target: { value } })
}

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('guardado del formulario de actividades', () => {
  it('crea una actividad válida al primer intento', async () => {
    const onSaved = open()
    fireEvent.change(screen.getByLabelText(/título/i), { target: { value: 'Nueva' } })
    fireEvent.change(screen.getByLabelText(/enlace/i), { target: { value: 'https://example.com' } })
    save()
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
    expect(activitiesRepository.create).toHaveBeenCalledWith(expect.objectContaining({
      start_time: '09:00', end_time: '10:00', title: 'Nueva',
    }))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('edita una actividad recibida con segundos sin tocar las horas', async () => {
    const onSaved = open(existing)
    expect((screen.getByLabelText(/hora de inicio/i) as HTMLInputElement).value).toBe('09:00')
    save()
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
    expect(activitiesRepository.update).toHaveBeenCalledWith('one', expect.objectContaining({
      start_time: '09:00', end_time: '10:00',
    }))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('valida las horas visibles actuales y retira el mensaje tras corregirlas', async () => {
    open(existing)
    setTime('hora de inicio', '10:00')
    save()
    expect(screen.getByRole('alert').textContent).toMatch(/posterior/)
    expect(activitiesRepository.update).not.toHaveBeenCalled()
    setTime('hora de fin', '11:00')
    expect(screen.queryByRole('alert')).toBeNull()
    save()
    await waitFor(() => expect(activitiesRepository.update).toHaveBeenCalledOnce())
    expect(activitiesRepository.update).toHaveBeenCalledWith('one', expect.objectContaining({
      start_time: '10:00', end_time: '11:00',
    }))
  })

  it('rechaza horarios iguales e invertidos según el formulario actual', () => {
    open(existing)
    setTime('hora de fin', '09:00')
    save()
    expect(screen.getByRole('alert').textContent).toMatch(/posterior/)
    setTime('hora de fin', '08:00')
    save()
    expect(screen.getByRole('alert').textContent).toMatch(/posterior/)
    expect(activitiesRepository.update).not.toHaveBeenCalled()
  })

  it('crea una serie semanal al primer intento', async () => {
    const onSaved = open()
    fireEvent.change(screen.getByLabelText(/título/i), { target: { value: 'Semanal' } })
    fireEvent.change(screen.getByLabelText(/enlace/i), { target: { value: 'https://example.com' } })
    fireEvent.click(screen.getByLabelText(/repetir cada semana/i))
    save()
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
    expect(activitiesRepository.createSeries).toHaveBeenCalledWith(
      expect.objectContaining({ start_time: '09:00', end_time: '10:00' }), null,
    )
  })

  it('guarda una excepción semanal con horas de Supabase sin modificarlas', async () => {
    const onSaved = open({ ...existing, series_id: 'series', occurrence_date: '2026-11-25' })
    save()
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
    expect(activitiesRepository.saveOccurrence).toHaveBeenCalledWith(
      expect.objectContaining({ series_id: 'series' }),
      expect.objectContaining({ start_time: '09:00', end_time: '10:00' }),
    )
  })

  it('impide guardar una excepción con horas iguales, pero permite la corrección actual', async () => {
    const onSaved = open({ ...existing, series_id: 'series', occurrence_date: '2026-11-25' })
    setTime('hora de fin', '09:00')
    save()
    expect(screen.getByRole('alert').textContent).toMatch(/posterior/)
    expect(activitiesRepository.saveOccurrence).not.toHaveBeenCalled()
    setTime('hora de fin', '11:00')
    save()
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
    expect(activitiesRepository.saveOccurrence).toHaveBeenCalledWith(
      expect.anything(), expect.objectContaining({ start_time: '09:00', end_time: '11:00' }),
    )
  })

  it('carga y edita una serie con segundos al primer intento', async () => {
    vi.mocked(activitiesRepository.getSeries).mockResolvedValue({
      ...existing, id: 'series', start_date: '2026-11-25', until_date: null,
    })
    const onSaved = open({ ...existing, series_id: 'series', occurrence_date: '2026-11-25' })
    fireEvent.click(screen.getByLabelText(/toda la serie/i))
    await waitFor(() => expect(activitiesRepository.getSeries).toHaveBeenCalledWith('series'))
    await waitFor(() => expect(screen.getByRole('button', { name: /guardar cambios/i }).hasAttribute('disabled')).toBe(false))
    save()
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
    expect(activitiesRepository.updateSeries).toHaveBeenCalledWith(
      'series', expect.objectContaining({ start_time: '09:00', end_time: '10:00' }), null,
    )
  })

  it('impide guardar una serie con horario invertido', async () => {
    vi.mocked(activitiesRepository.getSeries).mockResolvedValue({
      ...existing, id: 'series', start_date: '2026-11-25', until_date: null,
    })
    open({ ...existing, series_id: 'series', occurrence_date: '2026-11-25' })
    fireEvent.click(screen.getByLabelText(/toda la serie/i))
    await waitFor(() => expect(activitiesRepository.getSeries).toHaveBeenCalledWith('series'))
    setTime('hora de fin', '08:00')
    save()
    expect(screen.getByRole('alert').textContent).toMatch(/posterior/)
    expect(activitiesRepository.updateSeries).not.toHaveBeenCalled()
  })
})
