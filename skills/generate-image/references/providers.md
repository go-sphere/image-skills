# Provider Setup

The client speaks the OpenAI Images API, so it works with OpenAI and with gateways
that copy that API. Settings live in one file:

`~/.config/generate-image/config.json`

| Field | Meaning |
| --- | --- |
| `api_key` | Required |
| `base_url` | Address including the version. Default: `https://api.openai.com/v1` |
| `input_endpoint` | Where `--ref` images go. `edits` (default) uploads files to `/images/edits`, as OpenAI does. `generations` sends `image_urls` to `/images/generations` |
| `model` | Used when `--model` is left out. Default: `gpt` |
| `models` | Short names for model IDs. `gpt` and `sunburst` exist already and can be replaced |

The client reads nothing from environment variables and never prints the key.

## Help the User Set It Up

1. Ask which provider they use, unless it is obvious.
2. If the file does not exist, create it from an example below with the key left as
   `YOUR_API_KEY`, then run `chmod 600` on it.
3. Ask the user to put the key into the file themselves. A key pasted into the chat
   stays in the conversation history, so do not ask for it there, and do not print
   the file once it holds a key.
4. Run `models` to check the connection. It is free.

## OpenAI

```json
{
  "api_key": "YOUR_API_KEY"
}
```

- `banana` and `seedream` are not available. Use `gpt` or `sunburst` for everything.
- The result has `usage` instead of `cost_usd`. For GPT Image 2.6 the price in USD is
  (text input x 5 + image input x 8 + output x 30) / 1,000,000 tokens. The text model
  that writes an SVG is billed on top.
- GIF and SVG need access on the OpenAI project. If the project cannot choose the SVG
  text model, add `--extra '{"svg":null}'`.

## APIMart

One key for GPT Image, Nano Banana, and Seedream. Create it at
https://apimart.ai/keys.

```json
{
  "base_url": "https://api.apimart.ai/v1",
  "api_key": "YOUR_API_KEY",
  "input_endpoint": "generations",
  "models": {
    "gpt": "gpt-image-2.6-flare",
    "sunburst": "gpt-image-2.6-sunburst",
    "banana": "gemini-nano-banana-3",
    "seedream": "seedream-5-5"
  }
}
```

- Every request returns a task ID. The client waits for the task by itself. Results
  can be collected again with `resume` for three days, free of charge.
- `cost_usd` in the result is the actual charge. Failed tasks are refunded.
- Parameters per model:
  `https://docs.apimart.ai/en/api-reference/images/<page>/generation.md`, where the
  page is `gpt-image-2.6`, `gemini-nano-banana-3`, `seedream-5-5`, or another model ID.
  Go by these pages rather than by the capabilities in the model list.
- Fixed-price variants suit large batches where quality matters less.
  `gpt-image-2.6-ext` costs about $0.0085 at 1k and ignores transparency; pick the
  version with `--extra '{"version":"sunburst"}'`. `nano-banana-3-ext` costs about
  $0.012; set the shape with `--extra '{"aspect_ratio":"16:9"}'` instead of `--size`.

## Another Gateway

1. Put its address, including `/v1`, into `base_url`, and run `models`.
2. Give the IDs it uses for GPT Image, Nano Banana, or Seedream the names `gpt`,
   `sunburst`, `banana`, and `seedream`. The client recognizes these families by ID,
   also with a prefix such as `openai/`. Other models get a plain request, and special
   parameters go into `--extra`.
3. Try one `--ref` edit and look at the result. If it fails, or ignores the reference,
   switch `input_endpoint` to the other value.

The image may come back as `b64_json`, as a URL, or as a task ID. A task is polled at
`GET {base_url}/tasks/{id}` until its status is `completed`, `succeeded`, or `failed`.
