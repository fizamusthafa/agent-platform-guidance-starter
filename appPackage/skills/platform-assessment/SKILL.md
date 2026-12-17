---
name: platform-assessment
description: Use when someone asks where to build an agent, asks to open the agent platform assessment, or wants to compare Microsoft 365 Copilot, Cowork, and Copilot Studio.
---

# Run the platform assessment

1. For a new assessment, call `show_platform_assessment` to open the widget. Pass only known choices that match the tool's enums. Never send project descriptions, policy details, names, or internal links to the tool.
2. If the widget doesn't render, ask for the audience, channel, who directs the work, and what the agent needs to do. Call the tool with those choices and show its text result. If the tool is unavailable, link to the [Microsoft wizard](https://microsoft.github.io/m365-copilot-studio-what-to-build-where/) and say you couldn't run the assessment.
3. Treat the result as a public guidance baseline. Keep its checks and [source](https://learn.microsoft.com/en-us/agents/agentic-choice/) visible. A recommendation is not an approval or a guarantee of feature or license availability.
4. When a completed assessment comes back with a request for a company policy review, do not open the widget again. Apply the `company-policy` skill and any installed policy skills in the conversation. Do not send policy content to the assessment tool.
