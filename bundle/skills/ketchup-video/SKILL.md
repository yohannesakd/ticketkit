---
name: ketchup-video
description: "Summarize this conversation's progress in a short subtitled video when the user asks for ketchup-video."
disable-model-invocation: true
---

# Catch up by video

Follow [ketchup](../ketchup/SKILL.md) to identify progress and outstanding decisions.
The video may be created outside the repository for this request.
Use the runtime's available video workflow and preserve its permissions.

Use the work's existing evidence and visuals. Do not invent results or screens.
Make each scene explain one point. Distinguish completed, running, failed, and unverified work.
Include a short subtitle for each scene without covering its content.
Hold each scene long enough to read its new words and subtitle.
Inspect a frame from each scene and check its duration before delivery.

Return the video and any unresolved user decisions.
If rendering fails, report the failure and provide the decisions in text.
