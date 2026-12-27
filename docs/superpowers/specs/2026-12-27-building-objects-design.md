# Interactive objects on the building's floors

**Why:** on the rooftop, clicking an activity calls agents there; on a floor, clicking an object does nothing. Floors should feel just as alive.

## What each object does

| Object | On click |
|---|---|
| Desk, chair, computer, keyboard, mouse, mug | Card with the agent's name, status and summary of the day, or "Secretária livre" |
| Ping-pong table | Two agents play |
| Gym equipment | One agent works out on it |
| Jukebox | Up to six agents dance, without music |
| Meeting tables, beanbags | Agents gather around, or sit |
| Kitchen, machines, shelves, plants, art, ATM, booths, servers, QA and the rest | One agent walks there and stays a few seconds, with a short bubble |
| Clock, lamp, door | Shows the time, switches on or off, opens or closes |

## Rules

- Only idle agents are called. Nobody who is working is interrupted. With nobody free: "Estão todos a trabalhar".
- Hovering shows the object's name and what a click does.
- Walls and floor do nothing.
- Only the person who clicks sees it, as on the rooftop.
- The local office does not change. Its panels (ATM, kanban, servers, booths) never open in the building, because they show local or demo data.

## Approaches

1. **Chosen: one table from object type to action, and a visitor mode in the 3D office that uses it.** Every object is covered in one place and the table can be tested.
2. Unlock the existing clicks in read-only mode. Less code, but opens the demo panels.
3. A separate click layer over the scene. Leaves the office untouched, but drifts from the objects.

## Left to the builder

Exact wording of labels and bubbles, durations, and where agents stand around each object.
