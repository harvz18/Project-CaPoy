export interface ProviderBookingCalendarDay {
  date: Date
  day: number
  inCurrentMonth: boolean
  isToday: boolean
  key: string
}

const pad = (value: number) => String(value).padStart(2, '0')

export const providerBookingDateKey = (value: Date) => (
  `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`
)

export const parseProviderBookingDate = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return undefined

  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  const parsed = new Date(year, month, day)
  return parsed.getFullYear() === year && parsed.getMonth() === month && parsed.getDate() === day
    ? parsed
    : undefined
}

export const providerBookingMonthStart = (value: Date) => (
  new Date(value.getFullYear(), value.getMonth(), 1)
)

export const getProviderBookingCalendarDays = (
  monthValue: Date,
  todayValue = new Date(),
): ProviderBookingCalendarDay[] => {
  const month = providerBookingMonthStart(monthValue)
  const gridStart = new Date(month)
  gridStart.setDate(gridStart.getDate() - gridStart.getDay())
  const todayKey = providerBookingDateKey(todayValue)
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const weekCount = Math.ceil((month.getDay() + daysInMonth) / 7)

  return Array.from({ length: weekCount * 7 }, (_, index) => {
    const date = new Date(gridStart)
    date.setDate(gridStart.getDate() + index)
    const key = providerBookingDateKey(date)
    return {
      date,
      day: date.getDate(),
      inCurrentMonth: date.getMonth() === month.getMonth(),
      isToday: key === todayKey,
      key,
    }
  })
}

export const providerBookingMonthLabel = (value: Date) => new Intl.DateTimeFormat('en-PH', {
  month: 'long',
  year: 'numeric',
}).format(value)

export const providerBookingSelectedDateLabel = (value: string) => {
  const date = parseProviderBookingDate(value)
  return date
    ? new Intl.DateTimeFormat('en-PH', {
        day: 'numeric',
        month: 'long',
        weekday: 'long',
        year: 'numeric',
      }).format(date)
    : value
}
