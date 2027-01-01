"""One route per contestant: Claude Code, Codex, Grok CLI, agy and DashScope.

Each route sends one message in a fresh context, with tools switched off, and
refuses the answer if a tool was used anyway. Gemini is asked by hand unless the
run was started with the agy route. No builder is sent a cap on its output.

You need your own sign-in for each command line you use. Only Qwen uses an API
key here (DASHSCOPE_API_KEY), and it is never asked without a recorded purse.
To seat another model, write a function with the same shape and add it to
TRANSPORT below and to PLAYERS in contest.py.
"""

import json, os, shutil, subprocess, tempfile, time, urllib.request, urllib.error, uuid
from pathlib import Path
from decimal import Decimal
from harness.util import save, sha, require

EFFORT = "medium"
NEON = "gemini-4-neon-medium"


def plain(**k):
    e = {q: os.environ[q] for q in ("HOME", "USER", "LOGNAME", "PATH") if q in os.environ}
    e.update(
        SHELL="/bin/zsh",
        TERM="xterm-256color",
        LANG="en_US.UTF-8",
        TMPDIR=os.environ.get("TMPDIR", "/tmp"),
        **k,
    )
    return e


def claude(model, texts, log, limit, work):
    body = [dict(type="text", text=t) for t in texts]
    cwd = work
    r = subprocess.run(
        [
            "claude",
            "-p",
            "--model",
            model,
            "--effort",
            EFFORT,
            "--tools",
            "",
            "--strict-mcp-config",
            "--setting-sources",
            "",
            "--safe-mode",
            "--disable-slash-commands",
            "--no-session-persistence",
            "--input-format",
            "stream-json",
            "--output-format",
            "stream-json",
            "--verbose",
        ],
        input=json.dumps(dict(type="user", message=dict(role="user", content=body))) + "\n",
        capture_output=True,
        text=True,
        cwd=cwd,
        env=plain(),
        timeout=limit,
    )
    L = [json.loads(x) for x in r.stdout.splitlines() if x.startswith("{")]
    last = next((x for x in L[::-1] if x.get("type") == "result"), {})
    u = last.get("usage") or {}
    if r.returncode or last.get("is_error") or not last.get("result"):
        raise RuntimeError(f"claude: {str(last.get('result'))[:300]} {r.stderr[:300]}")
    if any(
        b.get("type") in ("tool_use", "server_tool_use")
        for x in L
        if x.get("type") == "assistant"
        for b in x["message"].get("content", [])
        if isinstance(b, dict)
    ):
        raise RuntimeError("Opus attempted a tool")
    return last["result"], dict(
        by=sorted({x["message"].get("model") for x in L if x.get("type") == "assistant"} - {None}),
        tokens_in=sum(
            u.get(k) or 0
            for k in ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens")
        ),
        cached=u.get("cache_read_input_tokens") or 0,
        tokens_out=u.get("output_tokens"),
    )


OFF = "shell_tool unified_exec unified_exec_tty apps browser_use browser_use_external computer_use in_app_browser image_generation multi_agent plugins remote_plugin goals sleep_tool tool_suggest hooks view_image code_mode_host shell_snapshot skill_mcp_dependency_install multi_agent_v2 code_mode code_mode_only model_catalog_lookup model_catalog_in_context defer_async_user_messaging send_message_to_user_async deferred_tool_world_state".split()


def codex(model, texts, log, limit, work, _card={}):
    # A separate CODEX_HOME keeps your own settings and instructions out of the contest.
    home = os.environ.get("CANYON_CODEX_HOME") or os.path.expanduser("~/.codex")
    env = plain(CODEX_HOME=home)
    cwd = work
    if model not in _card:
        c = next(
            m
            for m in json.loads(
                subprocess.run(
                    ["codex", "debug", "models"], capture_output=True, text=True, env=env, cwd=cwd
                ).stdout
            )["models"]
            if m["slug"] == model
        )
        c.update(
            tool_mode="direct",
            experimental_supported_tools=[],
            multi_agent_version=None,
            shell_type="disabled",
            apply_patch_tool_type=None,
            supports_search_tool=False,
        )
        _card[model] = os.path.join(os.path.dirname(log), "model-card.json")
        json.dump({"models": [c]}, open(_card[model], "w"))
    cmd = (
        [
            "codex",
            "exec",
            "--ephemeral",
            "--ignore-user-config",
            "--ignore-rules",
            "--skip-git-repo-check",
            "-m",
            model,
            "--json",
            "-o",
            os.path.join(cwd, "final.txt"),
            "-c",
            'web_search="disabled"',
            "-c",
            "project_doc_max_bytes=0",
            "-c",
            "include_permissions_instructions=false",
            "-c",
            "include_apps_instructions=false",
            "-c",
            "include_environment_context=false",
            "-c",
            "skills.include_instructions=false",
            "-c",
            "include_collaboration_mode_instructions=false",
            "-c",
            "agents.enabled=false",
            "-c",
            f'model_catalog_json="{_card[model]}"',
            "-c",
            f'model_reasoning_effort="{EFFORT}"',
        ]
        + [x for f in OFF for x in ("--disable", f)]
        + ["-C", cwd, "-s", "read-only"]
        + ["-"]
    )
    r = subprocess.run(
        cmd, input="\n\n".join(texts), capture_output=True, text=True, cwd=cwd, env=env, timeout=limit
    )
    L = [json.loads(x) for x in r.stdout.splitlines() if x.startswith("{")]
    u = next((x.get("usage") for x in L[::-1] if x.get("usage")), None) or {}
    reply = (
        open(os.path.join(cwd, "final.txt")).read()
        if os.path.exists(os.path.join(cwd, "final.txt"))
        else ""
    )
    if r.returncode or not reply.strip():
        raise RuntimeError(f"codex: exit {r.returncode} {r.stderr[-250:]}")
    if any(
        x.get("type") in ("error", "turn.failed")
        or x.get("type") == "item.completed"
        and x["item"].get("type") not in ("agent_message", "reasoning")
        for x in L
    ):
        raise RuntimeError("Astra returned a non-message item")
    return reply, dict(
        by=[model],
        tokens_in=u.get("input_tokens"),
        cached=u.get("cached_input_tokens"),
        tokens_out=u.get("output_tokens"),
        items=sorted(
            {
                x["item"].get("type")
                for x in L
                if x.get("type") == "item.completed" and isinstance(x.get("item"), dict)
            }
        ),
    )


NOT = "run_terminal_cmd read_file search_replace list_dir grep write kill_task get_task_output wait_tasks task Agent todo_write scheduler_create scheduler_delete scheduler_list monitor search_tool use_tool workflow enter_plan_mode exit_plan_mode ask_user_question send_feedback image_gen image_edit image_to_video reference_to_video x_user_search x_semantic_search x_keyword_search x_thread_fetch web_search web_fetch".split()


def grok(model, texts, log, limit, work):
    env = plain()
    if os.environ.get("CANYON_GROK_HOME"):
        env["HOME"] = os.environ["CANYON_GROK_HOME"]
    cwd = work
    more = []
    body = lambda t: json.dumps([dict(type="text", text=q) for q in t])
    r = subprocess.run(
        [
            shutil.which("grok") or os.path.expanduser("~/.grok/bin/grok"),
            "--session-id",
            str(uuid.uuid4()),
            "-m",
            model,
            "--prompt-json",
            body(texts),
            *more,
            "--verbatim",
            "--output-format",
            "json",
            "--tools",
            "todo_write",
            "--disallowed-tools",
            ",".join(NOT),
            "--effort",
            EFFORT,
            "--disable-web-search",
            "--no-memory",
            "--no-subagents",
            "--no-plan",
            "--permission-mode",
            "dontAsk",
            "--no-auto-update",
            "--max-turns",
            "1",
        ],
        capture_output=True,
        text=True,
        cwd=cwd,
        env=env,
        timeout=limit,
    )
    try:
        d = json.loads(r.stdout)
    except ValueError:
        raise RuntimeError(f"grok: exit {r.returncode} {r.stderr[-250:]}")
    reply = d.get("result") or d.get("text") or d.get("response") or ""
    u = d.get("usage") or {}
    if r.returncode or not reply.strip():
        raise RuntimeError("grok: empty answer")
    if d.get("is_error") or d.get("tool_calls"):
        raise RuntimeError("Grok did not return a clean message")
    return reply, dict(
        by=[d.get("model") or model],
        tokens_in=u.get("input_tokens") or u.get("prompt_tokens"),
        cached=u.get("cache_read_input_tokens") or u.get("cached_input_tokens"),
        tokens_out=u.get("output_tokens") or u.get("completion_tokens"),
    )


def neon(model, texts, log, limit, work):
    deny = "read_file write_file read_url execute_url download_url command mcp".split()
    settings = {"permissions": {"allow": [], "deny": [tool + "(*)" for tool in deny]}}
    cmd = [
        shutil.which("agy") or str(Path.home() / ".gemini/bin/agy"),
        "--no-server",
        "--sandbox",
        "--disable-slash-commands",
        "--settings",
        json.dumps(settings),
        "--model",
        NEON,
        "--input-format",
        "stream-json",
        "--output-format",
        "stream-json",
        "--print-timeout",
        f"{limit - 10}s",
    ]
    payload = dict(event="user", message=dict(content="\n\n".join(texts)))
    r = subprocess.run(
        cmd,
        cwd=work,
        env=plain(),
        input=json.dumps(payload) + "\n",
        capture_output=True,
        text=True,
        timeout=limit,
    )
    events = [json.loads(x) for x in r.stdout.splitlines() if x.startswith("{")]
    init = [x["init"] for x in events if x.get("event") == "init"]
    results = [x["result"] for x in events if x.get("event") == "result"]
    steps = [x["step_update"] for x in events if x.get("step_update")]
    require(
        len(init) == len(results) == 1 and r.returncode == 0,
        f"agy failed, exit {r.returncode}, {r.stderr[-200:]}",
    )
    out = results[0]
    require(init[0].get("model") == NEON and out.get("model", NEON) == NEON, "agy model mismatch")
    require(out.get("status") == "SUCCESS" and out.get("num_turns") == 1, "agy did not finish one turn")
    require(
        not any(
            s.get("step_type") in {"tool", "tool_call"} or s.get("tool_info") or s.get("subagent_info")
            for s in steps
        ),
        "agy used tools",
    )
    u = out["usage"]
    return out["response"], dict(
        by=[model],
        selector=NEON,
        tokens_in=u["input_tokens"],
        tokens_out=u["output_tokens"],
        cached=u.get("cache_read_tokens", 0),
        turns=out["num_turns"],
    )


# A conservative rate card, USD per million tokens: input, output, cached input. Check it before you pay.
PRICE = [Decimal("1.50"), Decimal("4.50"), Decimal("0.15")]
# No output cap is sent: the other four builders have none. This is only the size each
# reservation assumes, the longest thinking answer the model's own page allows.
RESERVED_OUT = 262144


def price(nin, nout, cached=0):
    require(0 <= cached <= nin and nout >= 0, "invalid usage")
    return ((nin - cached) * PRICE[0] + nout * PRICE[1] + cached * PRICE[2]) / 1_000_000


def reserve(book, prompt):
    # Budget by UTF-8 bytes plus ample overhead, without a cache discount.
    require(
        book.get("contest") == "canyon-engineering"
        and isinstance(book.get("yes"), str)
        and book["yes"].strip()
        and 0 < book["ceiling"] <= 10,
        "missing Qwen approval for this contest",
    )
    require(not book.get("hold"), "unresolved usage, no retry")
    limit = price(len(prompt.encode("utf8")) + 8192, RESERVED_OUT)
    require(Decimal(str(book["spent"])) + limit <= Decimal(str(book["ceiling"])), "Qwen cap reached")
    return limit


def qwen(model, texts, log, limit, work):
    folder = Path(log).parent
    path = folder.parents[2] / "purse-qwen4-max.json"
    book = json.loads(path.read_text())
    prompt = "\n\n".join(texts)
    hold = reserve(book, prompt)
    key = os.environ.get("DASHSCOPE_API_KEY", "").strip()
    require(bool(key), "set DASHSCOPE_API_KEY first")
    body = dict(
        model=model,
        messages=[dict(role="user", content=[dict(type="text", text=prompt)])],
        stream=True,
        stream_options=dict(include_usage=True),
        enable_thinking=True,
        reasoning_effort=EFFORT,
    )
    req = urllib.request.Request(
        "https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions",
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json", "Authorization": "Bearer " + key},
    )
    ident = sha(folder / "prompt.txt")
    book["hold"] = dict(usd=float(hold), prompt=ident)
    save(path, json.dumps(book, indent=2))
    say = []
    use = {}
    end = None
    selectors = set()
    ids = set()
    start = time.monotonic()
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            for raw in r:
                line = raw.decode().strip()
                if line == "data: [DONE]":
                    break
                if not line.startswith("data:"):
                    continue
                d = json.loads(line[5:])
                if d.get("model"):
                    selectors.add(d["model"])
                if d.get("id"):
                    ids.add(d["id"])
                use = d.get("usage") or use
                for c in d.get("choices") or []:
                    say.append((c.get("delta") or {}).get("content") or "")
                    end = c.get("finish_reason") or end
                if time.monotonic() - start > limit:
                    raise TimeoutError("Qwen stream timed out")
    except urllib.error.HTTPError as exc:
        raise RuntimeError(f"Qwen HTTP {exc.code}, review reservation before retrying") from None
    nin, nout = use["prompt_tokens"], use["completion_tokens"]
    hit = (use.get("prompt_tokens_details") or {}).get("cached_tokens") or 0
    require(nin > 0 and nout > 0, "missing usage")
    cost = Decimal(str(use.get("cost") or price(nin, nout, hit)))
    info = dict(
        by=sorted(selectors) or [model],
        ids=sorted(ids),
        tokens_in=nin,
        tokens_out=nout,
        cached=hit,
        usd=float(cost),
        basis="API" if use.get("cost") else "series rate card",
        finish=end,
    )
    reply = "".join(say)
    save(folder / "meter.json", json.dumps(dict(info=info, reply=reply), ensure_ascii=False, indent=2))
    require(0 <= cost <= hold, "Qwen charge exceeds reserve")
    book["charges"].append(dict(prompt=ident, **info))
    book["spent"] = float(Decimal(str(book["spent"])) + cost)
    book["hold"] = None
    save(path, json.dumps(book, indent=2))
    require(end == "stop", "incomplete Qwen response")
    return reply, info


class Waiting(RuntimeError):
    """A seat that a person answers has no saved reply yet."""


def hand(model, prompt, folder):
    """Gemini by hand: a person pastes prompt.txt into a new conversation and saves the reply."""
    reply = folder / "reply.md"
    if not reply.exists():
        raise Waiting(f"paste {folder / 'prompt.txt'} and save the answer as {reply}")
    text = reply.read_text(encoding="utf8").strip()
    require(bool(text), "empty pasted reply")
    return text, dict(by=[model], selector="pasted by the host", tokens_in=None, tokens_out=None)


STAND_INS = ("claude-sonnet-5-6", "claude-haiku-5-5")
TRANSPORT = {
    "claude-opus-5-6": claude,
    "gpt-6.3-astra": codex,
    "grok-4.7": grok,
    "qwen4-max": qwen,
    "gemini-4-neon-antigravity": neon,
    **{name: claude for name in STAND_INS},
}


# The two builders whose answers have run longest get thirty minutes for one answer, the rest fifteen.
HALF_HOUR = ("grok-4.7", "qwen4-max")


def request(model, prompt, folder, by_hand=False):
    start = time.monotonic()
    if by_hand:
        reply, info = hand(model, prompt, folder)
        return dict(reply=reply, info=dict(info, via="hand", seconds=0, effort=None))
    transport = TRANSPORT[model]
    with tempfile.TemporaryDirectory(prefix="game-room-") as work:
        reply, info = transport(
            model, [prompt], str(folder / "call"), 1800 if model in HALF_HOUR else 900, work
        )
    return dict(
        reply=reply,
        info=dict(
            info, via=transport.__name__, seconds=round(time.monotonic() - start, 2), effort=EFFORT
        ),
    )
