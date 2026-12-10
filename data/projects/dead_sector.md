---
id: dead_sector
order: 60
navTitle: Dead Sector
section: Collaborative game projects
hidden: false
links:
  github: ''
  demo: https://futuregames.itch.io/dead-sector
card:
  description: Top-down sci-fi shooter in Unity. I built the menus, the quest system, scene loading and dialog.
  imageCaption: Splash screen for Dead Sector
  duration: 4 weeks
  teamSize: 16
pageTitle: Project - Dead Sector
heroImage: /assets/uploads/dead_sector.jpg
heroVideoUrl: https://youtu.be/NRYq1QncCZc?t=12
projectName: Dead Sector
projectType: 'Game Project 2 · Futuregames'
flairs:
- Unity
- C#
- Group Project
- Futuregames
projectInfo:
- label: Team Size
  value: 16
- label: Engine
  value: Unity
- label: Language
  value: C#
- label: Duration
  value: 4 weeks
highlights:
- Built the menu system, a view manager with a history stack, additive views and animated transitions
- Built a ScriptableObject quest chain with item, area and input objectives
- Added async scene loading behind a loading screen with progress and tips
- Built the dialog system for popups and queued speech bubbles
galleryImages:
- /assets/uploads/dead_sector.jpg
- https://img.itch.zone/aW1hZ2UvMzM3OTAxMS8yMDE3NzQ1MS5wbmc=/original/gtnvjO.png
videoURL: ''
---

Dead Sector is a top-down sci-fi shooter where the player has to find their way off an alien-infested space ship. It was made in 4 weeks by a team of 16 at Futuregames. I worked on the parts that tie the game together: the menus, the quest system, scene loading and dialog, plus a couple of shared tools the rest of the team used. The in-game HUD, like the action bar and the health and mana bars, was made by others.

## Menu Views

Every menu in the game (main menu, pause, death screen, inventory, popups) is a `MenuView`, and a single `MenuViewManager` decides which ones are open. Views can be opened in two ways:

- **Replacing** the current view, which remembers the old one on a history stack, so a Back button just calls `ShowLast()`.
- **Additively** on top of what's already open, for things like popups. If the same view is already open, the manager can make a temporary copy of it instead, which is destroyed when it closes.

Every view scales in and out with DOTween, and each one can say whether it pauses the game while it's open.

```csharp Showing a view and remembering the last one
public static async void Show(MenuView view, bool rememberCurrent = true)
{
    if (Instance.currentView && Instance.currentView != view)
    {
        if (rememberCurrent)
            Instance.history.Push(Instance.currentView);

        await HideViewAsync(Instance.currentView);
    }

    view.transform.localScale = Vector3.zero;
    view.Show();
    view.transform.DOScale(Vector3.one, 0.5f).SetEase(Ease.OutBack);

    Instance.currentView = view;
    Instance.openViews.Add(view);
}
```

## Quest System

The quests are what move the player through the ship. Each quest is a ScriptableObject that points to the quest before it and the one after it, so designers could build the whole chain in the editor. A quest can't start until the previous one is done, and finishing one starts the next automatically. A quest can also give the player a level when it's completed.

There are a few kinds of objectives:

- **Item objectives** count items handed out by anything that implements `IQuestItemGiver`, like a pickup in the level.
- **Area objectives** use a `QuestEnemyTracker` that finds every enemy inside a box and counts the objective as done when they're all dead. It's just another item giver, so the quest side didn't need to know about enemies at all.
- **Input objectives** wait for the player to press a specific input action, meant for tutorial steps. Their description fills in the player's actual keybind wherever it says `[KEYBIND]`, so it always shows the right key.

Objective descriptions can also include `<itemC>` and `<itemT>`, which are replaced with the current and total count. The enemy objectives in the game use it as `<itemC> enemies out of <itemT>`. The `QuestObjectiveManager` raises events when a quest starts, updates or completes, and the objective UI just listens to those.

## Loading and Dialog

Scene changes go through a `SceneLoader` that loads the next scene asynchronously behind a loading screen. The screen shows a progress bar, a spinning icon and a random gameplay tip from a ScriptableObject list.

Dialog goes through a `DialogManager` with two kinds of dialog: popups in the middle of the screen, and speech bubbles. Both are menu views, opened additively through the `MenuViewManager`. Speech bubbles are queued, so several lines triggered at once play one after the other instead of on top of each other, and popups have an optional queue of their own.

## Shared Tools

I also brought two small tools of my own into the project:

- **Object pools:** a named pool manager with an `IPoolable` interface, for reusing objects instead of creating and destroying them.
- **Loggers:** ScriptableObject loggers with their own prefix and color that can be turned on and off per system, so each system's logs could be filtered without commenting out `Debug.Log` calls.
