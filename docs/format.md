# Input and comparison rules

Use UTF-8 JSON. Each run can contain at most 1,500 calls. The viewer and CLI limit files to 8 MiB each. Avoid real secrets in fixtures.

## Native steps

```json
{
  "steps": [
    {"name": "read", "args": {"path": "cart.ts"}, "status": "ok", "ms": 27},
    {"name": "check", "args": {}, "status": "pending"}
  ]
}
```

- Supply names of 1–128 ASCII letters, digits, underscores, dots, colons, slashes or hyphens.
- Each args value must be a JSON object. Object keys are sorted recursively. Arrays retain order. Maximum depth is 64. Use strings for identifiers outside the JavaScript safe integer range.
- Status must be ok, error or pending. Omit ms when unavailable. Durations are integers from 0 through 10¹² milliseconds.
- Total time sums tool durations, including overlapping work. One missing duration makes the total unknown. An empty steps array represents zero calls and zero time.

## Message adapters

Pass an array of messages directly or wrap it in an object under `messages`. Send the full conversation in chronological order. Use just one representation per file.

| Input | Request | Result |
| --- | --- | --- |
| [Claude Messages](../examples/claude.json) | Assistant content blocks of type tool_use, with id, name and input | User tool_result blocks with tool_use_id. The is_error boolean defaults to false. |
| [Chat Completions](../examples/chat.json) | Assistant tool_calls entries with id, type function, function.name and JSON-encoded function.arguments | Tool-role messages with tool_call_id count as completed. Use native steps for explicit errors. |

Each ID must be unique within its run. Results may arrive out of order. A missing result produces a pending call. Orphan or duplicate results are invalid. Message adapters cannot infer timing. Text and unsupported blocks are skipped. A message trace with no recognized calls is rejected to avoid a misleading empty comparison. Streaming chunks, server-side tools, Claude Code session JSONL and Responses API events need conversion first.

## Why a retry stays local

The engine uses dynamic programming over two ordered sequences. A gap costs 2. Equal tool names cost 0 to align with equal arguments and 1 with different arguments. Different names cannot pair. Resolve ties by pairing, then removing, then adding. Status changes are classified after alignment so a failed attempt can be compared directly to the original call. A renamed tool appears as a removal plus an addition.

The matrix uses O(n × m) time and space after normalizing inputs. At the call limit its unsigned 16-bit cells occupy about 4.3 MiB. First divergence is a one-based aligned row number, or null for no differences. Original one-based indexes remain on each side.
