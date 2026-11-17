import * as React from "react"
import { SearchIcon } from "lucide-react"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { SegmentedControl } from "@/components/product/segmented-control"

export type Filter = { value: string; label: string; count: number }

type FilterBarProps = {
  query: string
  onQueryChange: (query: string) => void
  filters: Filter[]
  filter: string
  onFilterChange: (value: string) => void
  // More controls at the end, for example a filter menu.
  children?: React.ReactNode
}

// Search and one set of filters above a list. Each filter shows its count.
export function FilterBar({
  query,
  onQueryChange,
  filters,
  filter,
  onFilterChange,
  children,
}: FilterBarProps) {
  return (
    <div data-slot="filter-bar" className="flex flex-wrap items-center gap-2">
      <InputGroup className="w-56 max-w-full">
        <InputGroupAddon>
          <SearchIcon aria-hidden />
        </InputGroupAddon>
        <InputGroupInput
          aria-label="Search tickets"
          placeholder="Search tickets"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
        />
      </InputGroup>
      <SegmentedControl
        aria-label="Show"
        options={filters}
        value={filter}
        onChange={onFilterChange}
      />
      {children}
    </div>
  )
}
