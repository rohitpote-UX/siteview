/** Where this phone is, once, when someone taps. null when it is refused or cannot be found in time. */
export const here = () => new Promise<{ lat: number; lng: number } | null>((done) => {
  if (!navigator.geolocation) return done(null)
  navigator.geolocation.getCurrentPosition((p) => done({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) }), () => done(null), { enableHighAccuracy: true, timeout: 12_000, maximumAge: 30_000 })
})
