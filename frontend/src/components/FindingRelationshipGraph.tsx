import '@xyflow/react/dist/style.css'

import { useMemo, useState } from 'react'
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react'
import { GitBranch, Info, X } from 'lucide-react'

import { SeverityChip } from '@/components/SeverityChip'
import type { FindingGraphResponse, GraphEdge, GraphNode } from '@/lib/api'

interface FindingNodeData extends Record<string, unknown> {
  finding: GraphNode
  selected: boolean
  onSelect: (id: number) => void
}

const NODE_STYLE_BY_SEVERITY: Record<string, string> = {
  Critical: 'border-red-600 bg-red-950/20 dark:border-red-400',
  High: 'border-orange-500 bg-orange-950/15 dark:border-orange-400',
  Medium: 'border-amber-500 bg-amber-500/10 dark:border-amber-400',
  Low: 'border-sky-500/60 bg-sky-500/5 dark:border-sky-400/70',
}

const GRAPH_SEVERITIES = ['Critical', 'High', 'Medium', 'Low'] as const
const ENGINES = ['all', 'mobsf', 'androguard', 'quark'] as const

function GraphFindingCard({ data }: NodeProps<Node<FindingNodeData>>) {
  const { finding, selected, onSelect } = data
  const sevStyle = NODE_STYLE_BY_SEVERITY[finding.severity] ?? 'border-border bg-card'
  const engines =
    finding.contributing_engines.length > 0 ? finding.contributing_engines : [finding.source]

  return (
    <div
      className={`w-[228px] rounded-md border-2 text-left shadow-sm transition-shadow ${sevStyle} ${
        selected ? 'ring-2 ring-primary ring-offset-1' : ''
      }`}
    >
      <Handle type="target" position={Position.Left} className="!h-2 !w-2 !bg-foreground/60" />
      <button
        type="button"
        aria-label={finding.title}
        onClick={() => onSelect(finding.id)}
        className="nodrag block w-full px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="flex items-center justify-between gap-1.5">
          <SeverityChip severity={finding.severity} />
          <span className="truncate font-mono text-[10px] uppercase text-muted-foreground">
            {finding.category}
          </span>
        </div>
        <p className="mt-1.5 line-clamp-2 text-xs font-medium leading-4 text-foreground">
          {finding.title}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {engines.map((eng) => (
            <span
              key={eng}
              className="rounded border border-border bg-background/80 px-1.5 py-0.5 font-mono text-[10px] text-foreground"
            >
              {eng}
            </span>
          ))}
        </div>
      </button>
      <Handle type="source" position={Position.Right} className="!h-2 !w-2 !bg-foreground/60" />
    </div>
  )
}

const nodeTypes = {
  findingNode: GraphFindingCard,
}

function laneForSeverity(severity: string): number {
  if (severity === 'Critical' || severity === 'High') return 0
  if (severity === 'Medium') return 1
  return 2
}

export function FindingRelationshipGraph({
  graph,
  loading = false,
}: {
  graph: FindingGraphResponse | null
  loading?: boolean
}) {
  const [selectedSeverities, setSelectedSeverities] = useState<string[]>([
    'Critical',
    'High',
    'Medium',
    'Low',
  ])
  const [engineFilter, setEngineFilter] = useState<string>('all')
  const [selectedFindingId, setSelectedFindingId] = useState<number | null>(null)

  const toggleSeverity = (sev: string) => {
    setSelectedSeverities((prev) =>
      prev.includes(sev)
        ? prev.length > 1
          ? prev.filter((item) => item !== sev)
          : prev
        : [...prev, sev],
    )
  }

  const filteredNodes = useMemo(() => {
    const rawNodes = Array.isArray(graph?.nodes) ? graph.nodes : []
    return rawNodes.filter((node) => {
      if (!selectedSeverities.includes(node.severity)) return false
      if (engineFilter === 'all') return true
      const itemEngines = Array.isArray(node.contributing_engines) ? node.contributing_engines : []
      return node.source === engineFilter || itemEngines.includes(engineFilter)
    })
  }, [graph, selectedSeverities, engineFilter])

  const filteredNodeIds = useMemo(() => new Set(filteredNodes.map((n) => n.id)), [filteredNodes])

  const filteredEdges: GraphEdge[] = useMemo(() => {
    const rawEdges = Array.isArray(graph?.edges) ? graph.edges : []
    return rawEdges.filter(
      (edge) =>
        filteredNodeIds.has(edge.source_finding_id) && filteredNodeIds.has(edge.target_finding_id),
    )
  }, [graph, filteredNodeIds])

  const { flowNodes, flowEdges } = useMemo(() => {
    const laneRow = [0, 0, 0]
    const nodes: Node<FindingNodeData>[] = filteredNodes.map((finding) => {
      const lane = laneForSeverity(finding.severity)
      const row = laneRow[lane]
      laneRow[lane] += 1
      return {
        id: String(finding.id),
        type: 'findingNode',
        initialWidth: 228,
        initialHeight: 100,
        position: { x: 40 + lane * 290, y: 24 + row * 124 },
        data: {
          finding,
          selected: finding.id === selectedFindingId,
          onSelect: (id: number) => setSelectedFindingId(id),
        },
      }
    })

    const edges: Edge[] = filteredEdges.map((edge) => ({
      id: String(edge.id),
      source: String(edge.source_finding_id),
      target: String(edge.target_finding_id),
      label: edge.is_inferred ? `Potential · ${edge.relationship_type}` : edge.relationship_type,
      animated: false,
      style: {
        strokeDasharray: edge.is_inferred ? '5 4' : undefined,
        strokeWidth: edge.is_inferred ? 1.25 : 2,
      },
      markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14 },
    }))
    return { flowNodes: nodes, flowEdges: edges }
  }, [filteredNodes, filteredEdges, selectedFindingId])

  const selectedNode = useMemo(
    () => filteredNodes.find((n) => n.id === selectedFindingId) ?? null,
    [filteredNodes, selectedFindingId],
  )

  const relatedEdges = useMemo(() => {
    if (!selectedNode) return []
    return filteredEdges.filter(
      (edge) =>
        edge.source_finding_id === selectedNode.id || edge.target_finding_id === selectedNode.id,
    )
  }, [filteredEdges, selectedNode])

  return (
    <section className="card overflow-hidden" aria-label="Finding relationship graph">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-4 sm:px-5">
        <div>
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <h2 className="card-title">High / Medium / Low finding relationship graph</h2>
          </div>
          <p className="card-description">
            Click any finding node to inspect supporting evidence and remediation. Edges appear only
            when shared code, component, or control evidence exists.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1" role="group" aria-label="Graph severity filter">
            {GRAPH_SEVERITIES.map((sev) => {
              const active = selectedSeverities.includes(sev)
              return (
                <button
                  key={sev}
                  type="button"
                  onClick={() => toggleSeverity(sev)}
                  className={`rounded border px-2 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-card text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {sev}
                </button>
              )
            })}
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>Engine</span>
            <select
              aria-label="Filter graph by engine"
              value={engineFilter}
              onChange={(event) => setEngineFilter(event.target.value)}
              className="rounded border border-input bg-card px-2 py-1 text-xs text-foreground"
            >
              {ENGINES.map((eng) => (
                <option key={eng} value={eng}>
                  {eng === 'all' ? 'All engines' : eng}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {graph?.truncated ? (
        <div className="border-b border-border bg-secondary/35 px-4 py-2 text-xs text-muted-foreground sm:px-5">
          Showing top {graph.nodes.length} highest-severity findings to keep interaction responsive.
        </div>
      ) : null}

      {!loading && filteredNodes.length > 0 && filteredEdges.length === 0 ? (
        <div className="flex items-center gap-2 border-b border-border bg-secondary/35 px-4 py-2.5 text-xs text-muted-foreground sm:px-5">
          <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            No evidence-backed relationships were found between matching findings; independent
            finding nodes are displayed below.
          </span>
        </div>
      ) : null}

      {loading ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">
          Loading finding graph...
        </p>
      ) : filteredNodes.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">
          No High, Medium, or Low findings match the selected graph filters.
        </p>
      ) : (
        <div className="grid lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="h-[380px] w-full bg-secondary/20">
            <ReactFlow
              nodes={flowNodes}
              edges={flowEdges}
              nodeTypes={nodeTypes}
              fitView
              onNodeClick={(_event, node) => setSelectedFindingId(Number(node.id))}
              proOptions={{ hideAttribution: true }}
            >
              <Background />
              <Controls showInteractive={false} />
            </ReactFlow>
          </div>

          <aside className="border-t border-border bg-card p-4 lg:border-l lg:border-t-0">
            {selectedNode ? (
              <div className="space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <SeverityChip severity={selectedNode.severity} />
                    <span className="badge border-border bg-secondary text-foreground">
                      Confidence: {selectedNode.confidence}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label="Close finding details"
                    onClick={() => setSelectedFindingId(null)}
                    className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div>
                  <h3 className="text-sm font-semibold leading-snug text-foreground">
                    {selectedNode.title}
                  </h3>
                  <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                    Engines:{' '}
                    {(selectedNode.contributing_engines.length > 0
                      ? selectedNode.contributing_engines
                      : [selectedNode.source]
                    ).join(', ')}
                  </p>
                </div>

                {selectedNode.file_path || selectedNode.affected_component ? (
                  <div className="rounded border border-border bg-secondary/30 px-2.5 py-2 font-mono text-[11px] text-foreground">
                    {selectedNode.affected_component ? (
                      <p className="break-all">Component: {selectedNode.affected_component}</p>
                    ) : null}
                    {selectedNode.file_path ? (
                      <p className="break-all">Location: {selectedNode.file_path}</p>
                    ) : null}
                    {selectedNode.affected_method ? (
                      <p className="break-all">Method: {selectedNode.affected_method}</p>
                    ) : null}
                  </div>
                ) : null}

                {selectedNode.evidence ? (
                  <div>
                    <p className="section-label">Evidence</p>
                    <p className="mt-1 max-h-28 overflow-auto break-words rounded border border-border bg-secondary/20 p-2 font-mono text-[11px] text-muted-foreground">
                      {selectedNode.evidence}
                    </p>
                  </div>
                ) : null}

                {selectedNode.recommendation ? (
                  <div>
                    <p className="section-label">Remediation</p>
                    <p className="mt-1 leading-relaxed text-foreground">
                      {selectedNode.recommendation}
                    </p>
                  </div>
                ) : null}

                {relatedEdges.length > 0 ? (
                  <div>
                    <p className="section-label">Connected evidence ({relatedEdges.length})</p>
                    <ul className="mt-1 space-y-1 text-[11px] text-muted-foreground">
                      {relatedEdges.map((edge) => (
                        <li key={edge.id} className="rounded border border-border px-2 py-1">
                          <span className="font-medium text-foreground">
                            {edge.is_inferred ? 'Potential' : 'Confirmed'} ({edge.relationship_type}
                            )
                          </span>
                          : {edge.evidence}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="flex h-full flex-col justify-center text-center text-xs text-muted-foreground">
                <p className="font-medium text-foreground">Select a node in the graph</p>
                <p className="mt-1 leading-relaxed">
                  Click any finding node to view contributing engines, affected components, raw
                  evidence, relationships, and remediation guidance.
                </p>
              </div>
            )}
          </aside>
        </div>
      )}
    </section>
  )
}
