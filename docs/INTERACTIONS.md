# Interactions

Attach an `interactions` array to any element in its block JSON. The build emits the delegated interaction runtime only for documents that contain configured interactions.

```json
{
  "id": "open-search",
  "type": "button",
  "props": { "text": "Search" },
  "interactions": [
    {
      "id": "open-panel",
      "trigger": { "type": "click", "target": "self" },
      "conditions": [],
      "actions": [
        { "type": "show", "target": "#search-panel" },
        { "type": "focus", "target": "#search-input" }
      ]
    }
  ],
  "children": []
}
```

Triggers include load, click, double-click, hover, leave, focus, blur, input, change, submit, keydown, enterView, leaveView, scroll, and named custom events. Targets can be `self`, `parent`, `component`, an element ID such as `#search-panel`, a selector string, or `{ "scope": "component", "selector": "..." }`.

Actions include visibility changes, state changes, text and style updates, safe attributes, focus, scroll, animation playback, dispatch, navigation, form submission, modules, data updates, list filtering and sorting, conditional branches, delays, and action groups. An action group can set `"mode": "parallel"`; ordinary action arrays run in order. Conditions support state, checked, attribute, value, text, and media queries. Module actions call an explicitly registered site module; Markdown and JSON content cannot register executable code.

Data bindings are declared on any element, for example `"bindings": { "text": { "path": "results.count", "format": "number" } }`. Supported binding targets are `text`, `value`, `checked`, `hidden`, allowlisted `attr:<name>`, and `style:<property>`. A data update action uses `{ "type": "setData", "key": "results.count", "value": 3 }`; trusted client modules can use the `EdgePressData` API described in [Elements](ELEMENTS.md). These data values are page-local and are not persisted as a server-side database.

When an interaction is retriggered, the previous asynchronous run with the same owner and interaction ID is cancelled. Action chains have depth and count limits. Errors are dispatched as `ep:interactionerror` events; the page content remains available if the runtime rejects an action.
