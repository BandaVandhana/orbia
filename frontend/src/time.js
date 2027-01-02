// Plan times are India time, whatever zone the viewer is in.
export const at = (value) => new Date(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value) ? `${value}:00+05:30` : value)

export const showWhen = (value) => (/^\d{4}-/.test(value)
  ? `${at(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} IST`
  : value)