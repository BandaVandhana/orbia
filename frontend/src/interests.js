export function toggleInterest(current, interest) {
  return current.includes(interest)
    ? current.filter((item) => item !== interest)
    : [...current, interest]
}
