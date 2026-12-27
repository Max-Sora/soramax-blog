import {calculate, example} from './estimate.mjs'

export const stages = ['received','diagnosis','approval','repairing','completed','collected']
export const ids = ['IRV-101','IRV-102']

export function newOrder(id) {
  if (!ids.includes(id)) throw new RangeError('Unknown demo order')
  return {id, stage:'received', decision:null, quote:calculate(example(id === ids[0]))}
}

export function advance(order, action) {
  if (action === 'reset') return newOrder(order.id)
  switch (order.stage) {
    case 'received':
      if (action === 'diagnose') return {...order, stage:'diagnosis'}
      break
    case 'diagnosis':
      if (action === 'review') return {...order, stage:'approval'}
      break
    case 'approval':
      if (order.quote.total === null) {
        if (action === 'resolve') return {...order, quote:calculate(example(true))}
      } else if (action === 'approve' || action === 'decline') {
        return {...order, stage:'repairing', decision:action}
      }
      break
    case 'repairing':
      if (action === 'complete') return {...order, stage:'completed'}
      break
    case 'completed':
      if (action === 'collect') return {...order, stage:'collected'}
      break
  }
  // Replays, conflicting decisions and out-of-order events have no effect.
  return order
}

export function demos() {
  return ids.map(id => advance(advance(newOrder(id),'diagnose'),'review'))
}

export function pricing(order) {
  const {quote, decision} = order
  const extra = Math.round(quote.hourly / 2)
  const approved = quote.total?.map(value => value + extra) ?? null
  const selected = decision === 'approve'
  return {
    extra, approved, declined:quote.total,
    added: selected ? extra : 0,
    total: selected ? approved : quote.total
  }
}
