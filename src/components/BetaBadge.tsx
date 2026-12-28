import { Badge } from '@/components/ui/elements'
interface BetaBadgeProps {
  className?: string
}

export function BetaBadge({ className }: BetaBadgeProps) {
  return (
    <Badge className={className ? `beta-badge ${className}` : 'beta-badge'}>
      Beta
    </Badge>
  )
}
