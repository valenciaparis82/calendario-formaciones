// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { App } from './App'
import { type Activity } from './lib/activities'
import { activitiesRepository } from './lib/data'
import { dayAndMonth, dayName, weekDays } from './lib/dates'

vi.mock('./lib/data', () => ({
  activitiesRepository: { listWeek: vi.fn() },
  errorMessage: (error: Error) => error.message,
  isConfigured: true,
  supabase: null,
}))

const sundayActivity: Activity = {
  id: 'sunday', created_at: '2026-11-01T00:00:00Z', activity_date: '2026-11-29',
  start_time: '09:00:00', end_time: '10:00:00', title: 'Actividad del domingo',
  description: null, link: 'https://example.com', color: 'aqua',
}

function columns(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('.day-column'))
}

function mobileColumns(): HTMLElement[] {
  return columns().sort((a, b) =>
    Number(a.style.getPropertyValue('--mobile-order')) - Number(b.style.getPropertyValue('--mobile-order')))
}

function checkDays(monday: string, days: string[]) {
  expect(mobileColumns()).toHaveLength(7)
  expect(mobileColumns().map((column) => column.querySelector('.day-title')?.textContent)).toEqual(days.map(dayName))
  expect(mobileColumns().map((column) => column.querySelector('.day-date')?.textContent)).toEqual(days.map(dayAndMonth))
  expect(columns().map((column) => column.querySelector('.day-title')?.textContent)).toEqual(weekDays(monday).map(dayName))
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-29T12:00:00Z'))
  vi.mocked(activitiesRepository.listWeek).mockResolvedValue([sundayActivity])
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks() })

describe('calendario móvil', () => {
  it('muestra el domingo primero sin mover ni duplicar su actividad', async () => {
    render(<App />)
    await act(async () => {})
    checkDays('2026-11-23', ['2026-11-29', ...weekDays('2026-11-23').slice(0, 6)])
    expect(mobileColumns()[0].textContent).toContain('Actividad del domingo')
    expect(screen.getAllByText('Actividad del domingo')).toHaveLength(1)
  })

  it('al cambiar de semana usa lunes a domingo y Hoy restaura el domingo primero', async () => {
    render(<App />)
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: 'Semana siguiente' }))
    await act(async () => {})
    checkDays('2026-11-30', weekDays('2026-11-30'))
    fireEvent.click(screen.getByRole('button', { name: 'Hoy' }))
    await act(async () => {})
    checkDays('2026-11-23', ['2026-11-29', ...weekDays('2026-11-23').slice(0, 6)])
    expect(vi.mocked(activitiesRepository.listWeek).mock.calls.map(([monday]) => monday)).toEqual(
      ['2026-11-23', '2026-11-30', '2026-11-23'],
    )
  })

  it('Hoy refresca el día aun cuando la semana no cambia, sin reordenar antes de pulsarlo', async () => {
    vi.setSystemTime(new Date('2026-11-25T12:00:00Z'))
    render(<App />)
    await act(async () => {})
    checkDays('2026-11-23', weekDays('2026-11-23').slice(2).concat(weekDays('2026-11-23').slice(0, 2)))
    vi.setSystemTime(new Date('2026-11-26T12:00:00Z'))
    checkDays('2026-11-23', weekDays('2026-11-23').slice(2).concat(weekDays('2026-11-23').slice(0, 2)))
    fireEvent.click(screen.getByRole('button', { name: 'Hoy' }))
    checkDays('2026-11-23', weekDays('2026-11-23').slice(3).concat(weekDays('2026-11-23').slice(0, 3)))
    expect(activitiesRepository.listWeek).toHaveBeenCalledTimes(1)
  })
})
