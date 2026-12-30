// Placeholder shapes shown while data loads, so an empty list / zero total never flashes before the real figures arrive.
export function Skeleton({ className = '', tone = 'bg-line/70' }) {
	return <span aria-hidden="true" className={`inline-block align-middle animate-pulse rounded-md ${tone} ${className}`} />
}

// Wrapper that tells screen readers something is loading (the shapes inside are aria-hidden).
export function SkeletonGroup({ className = '', label = 'Loading', children }) {
	return <div role="status" aria-busy="true" className={className}><span className="sr-only">{label}</span>{children}</div>
}

// Rows for a table body; pass the page's own cell class so the rows line up with real ones.
export function TableSkeletonRows({ rows = 5, cols, cellClassName = '' }) {
	return Array.from({ length: rows }, (_, r) => (
		<tr key={r} aria-hidden="true">
			{Array.from({ length: cols }, (_, c) => (
				<td key={c} className={cellClassName}><Skeleton className={`h-3.5 ${c === 0 ? 'w-20' : c === 1 ? 'w-36' : 'w-24'}`} /></td>
			))}
		</tr>
	))
}

// Receipt-tile placeholders matching the receipt grid.
export function TileSkeletons({ count = 10, className = 'grid grid-cols-2 gap-4 min-[700px]:grid-cols-3 min-[1050px]:grid-cols-5' }) {
	return (
		<SkeletonGroup className={className} label="Loading receipts">
			{Array.from({ length: count }, (_, i) => (
				<div key={i} aria-hidden="true">
					<Skeleton className="aspect-[1.15] w-full rounded-[14px]" />
					<Skeleton className="mt-3 h-3 w-3/4" />
					<Skeleton className="mt-2 h-3 w-1/2" />
				</div>
			))}
		</SkeletonGroup>
	)
}

// Stacked list rows (history lists, snapshot lists, organization cards).
export function ListSkeleton({ rows = 4, className = '', label = 'Loading' }) {
	return (
		<SkeletonGroup className={`grid ${className}`} label={label}>
			{Array.from({ length: rows }, (_, i) => (
				<div key={i} aria-hidden="true" className="flex items-center gap-3 border-t border-line py-4 first:border-t-0">
					<Skeleton className="size-8.5 shrink-0 rounded-lg" />
					<div className="grid flex-1 gap-2"><Skeleton className="h-3.5 w-1/3" /><Skeleton className="h-3 w-2/3" /></div>
					<Skeleton className="h-5 w-16 rounded-full" />
				</div>
			))}
		</SkeletonGroup>
	)
}
