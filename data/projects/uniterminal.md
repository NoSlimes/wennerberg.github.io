---
id: uniterminal
order: 30
navTitle: UniTerminal
section: Network and tools
links:
  github: https://github.com/NoSlimes/uniterminal
card:
  type: In-Game Command Console
  description: Attribute-based in-game command terminal for Unity. Supports static & instance methods, custom argument parsing, and context-aware auto-completion.
  imageCaption: UniTerminal — in-game developer console
  duration: 30/9-2025 -
  teamSize: 1
  status: intermittent development
pageTitle: Project - UniTerminal
heroImage: /assets/uploads/hero.webp
heroVideoUrl: ''
projectName: UniTerminal
projectType: 'In-Game Command Console · Solo Project'
flairs:
- Unity
- C#
- Tooling
- Reflection
projectInfo:
- label: Language
  value: C#
- label: Engine
  value: Unity
- label: License
  value: <a href="https://github.com/NoSlimes/UniTerminal/tree/main" target="_blank" rel="noopener noreferrer">MIT</a>
- label: Dependencies
  value: Unity
galleryImages: []
videoURL: ''
highlights:
- Optimizes developer velocity by providing a project-agnostic debug bridge.
- Implements a metadata baking system for near-zero-cost runtime command discovery.
- Supports complex argument parsing (Vectors, Enums, Quaternions) out of the box.
- Features a declarative API with bitwise flags for granular permission control.
---

UniTerminal is a high-performance in-game developer console designed to eliminate slow iteration loops. It serves as a project-agnostic bridge to game logic, enabling real-time state manipulation and testing without the need for constant recompilation or custom debug UIs.

## Metadata Baking

To keep UniTerminal's startup cost close to zero, I built a metadata baking system. Reflection-based consoles usually scan every assembly when the game starts, which means CPU spikes and hitchy loading screens.

UniTerminal does that work in the Editor instead. After every compile it collects all `[ConsoleCommand]` methods and serializes their metadata into a ScriptableObject, which the game just loads at startup.

The editor gets the command list from Unity's `TypeCache`, which already indexes attributes at compile time, so it only touches methods that actually have `[ConsoleCommand]` instead of reflecting over every method in every assembly. Mods loaded at runtime aren't in `TypeCache`, so for those it falls back to a reflection scan on a background thread (`Task.Run`, with progress shown through Unity's `Progress` API). The cache is also only saved when the commands actually changed, so it doesn't show up as a diff in version control for no reason.

This moves the reflection scan over every assembly to edit time, so the runtime only loads what was baked. In this example, loading from the baked cache takes ~1.8 ms, compared to ~9.6 seconds for a full runtime scan, about **5300x** faster.

```csharp Baking and loading the command cache
// Editor: TypeCache is indexed at compile time, so this only touches methods that
// actually have [ConsoleCommand], instead of every method in every assembly
var methods = TypeCache.GetMethodsWithAttribute<ConsoleCommandAttribute>();
for (int i = 0; i < methods.Count; i++)
{
    var entry = CreateCommandEntry(methods[i]);
    if (entry == null) continue;
    validCommands.Add(entry);
    RegisterEntryInDictionary(entry);
}

// Runtime: rebuilds the command dictionary from the baked metadata
public static void LoadCache()
{
    cache = Resources.Load<ConsoleCommandCache>("UniTerminal/UniTerminalCommandCache");

    foreach (var entry in cache.Commands)
    {
        var type = ResolveType(entry.DeclaringTypeName, typeCache);
        // ... resolve parameter types the same way ...
        var method = type.GetMethod(entry.MethodName, flags, null, paramTypes, null);

        // Static commands get a typed delegate, which is faster to call than MethodInfo.Invoke
        if (method.IsStatic)
            entry.Delegate = Delegate.CreateDelegate(Expression.GetActionType(paramTypes), method);

        RegisterEntryInDictionary(entry);
    }
}
```
Here's the load time using the cache and no runtime discovery:
![Fast runtime loading](/assets/uploads/supafast.png)

Aaaand, here's without
![Slow runtime loading w/ discovery](/assets/uploads/supaslow.png)

## Flexible API & Command Configuration

The system is built around a declarative, attribute-driven API. Developers can configure command behavior, permissions, and discovery directly at the method site using bitwise flags and dynamic providers.

### Permission Control via Bitwise Flags
The system utilizes a `CommandFlags` enum to manage command availability across different contexts. This allows for granular control, such as marking specific commands as "Cheat" only or stripping debug tools from release builds.

```csharp A debug-only cheat command
// Example: A cheat command restricted to debug builds and hidden from the help menu
[ConsoleCommand("ghost_mode", "Enables noclip and invisibility.", 
    Flags = CommandFlags.Cheat | CommandFlags.DebugOnly | CommandFlags.Hidden)]
public static void ToggleGhostMode(bool enabled) 
{
    Player.Instance.SetGhostMode(enabled);
}
```

### Intelligent Type Parsing & Suggestions
UniTerminal includes a custom parser for primitives and Unity-specific types, alongside a dynamic autocomplete system that allows for custom data providers.

```csharp Command with custom autocomplete
[ConsoleCommand("test_attack", "Tests an attack from the local player to a target player on a specified tile.", AutoCompleteProvider = nameof(TestAttackAutoComplete))]
public void TestAttackCommand(CommandResponseDelegate response, string weaponName, int sourceTileId, string targetPlayerName, int targetTileId)
{
    if (ItemDatabase.Instance.GetItemByName(weaponName) is not WeaponItemData weaponItem)
    {
        response($"Weapon '{weaponName}' not found.", false);
        return;
    }

    ulong nameToId = PlayerManager.Instance.GetAllPlayerInfo()
        .First(p => p.Username.ToString().Equals(targetPlayerName, StringComparison.OrdinalIgnoreCase)).ClientId;

    InitiateAttackOnTileServerRpc(weaponItem.ItemID, sourceTileId, nameToId, targetTileId);
}

// Dynamic provider used by the UI to suggest valid arguments to the user
private static IEnumerable<string> TestAttackAutoComplete(int argIndex)
{
    return argIndex switch
    {
        0 => ItemDatabase.Instance.AllData.Where(i => i is WeaponItemData).Select(i => i.InternalItemName),
        2 => PlayerManager.Instance.GetAllPlayerInfo().Select(p => p.Username.ToString()),
        _ => Enumerable.Empty<string>(),
    };
}
```

![UniTerminal autocomplete showcase](/assets/uploads/auto_complete.webp)

### Help and Overloads

Like every other command console in existence, UniTerminal has a help command. The help command lists all commands and their different overloads. Because the system tracks method signatures during the baking process, you can have multiple versions of the same command and the console will show you all of them.

```csharp Printing an error
[ConsoleCommand("error", "Prints an error")]
private static void ErrorCommand(CommandResponseDelegate r)
{
    r("This is a command error.", false);
}

[ConsoleCommand("error", "Prints an error with a message")]
private static void ErrorCommand(CommandResponseDelegate r, string message)
{
    r(message, false);
}
```

### Intelligent Hover Hints
While you're typing, the console looks at where your cursor is and tells you exactly which parameter you’re currently filling out. It’s smart enough to check if the command signature uses any of the internal `command response delegates` or not, shifting the index so it always highlights the correct argument name in the UI. 

If you have multiple overloads for a single command, it will even aggregate the parameter names for that slot (e.g., `message | duration`), so you always know what your options are without having to run the help command first.

### Zero-Maintenance Documentation
The best part is that the developer doesn't have to manually write or update documentation. Since the system "bakes" everything directly from the source code, the help command is always 100% accurate. If the developer changes a parameter name or adds a default value in the C# code, the console reflects that change immediately after the next compilation—no manual updates required. The obvious exception to this is the command description.

![Help command showcase](/assets/uploads/help_overloads.webp)

## Error Handling
Everyone runs into issues once in a while when coding. It's unavoidable. To keep those issues from crashing the whole program, UniTerminal wraps all command execution in try/catch blocks. In debug builds it outputs the full stack trace so the developer can track down what actually went wrong. Errors are displayed visually distinct in the console window. 

![UniTerminal errors](/assets/uploads/errors.webp)

## Workflow Features
*   **Hot-Reload Support:** Automatically rebuilds the command cache on assembly reload, ensuring the console is always in sync with the latest code changes.
*   **Argument Parsing:** Robust support for `Nullable` types, `Enums`, and standard Unity math types.


## Real-World Impact

UniTerminal has become the backbone of development iteration on **PlanetFactory**, enabling rapid prototyping and debugging of complex systems:

- **Real-time Parameter Tuning:** Adjust networking configurations and hex-grid mechanics on the fly without scene reloads, dramatically reducing iteration cycles.
- **Network State Injection:** Instantly simulate edge cases and force specific game states to validate networking logic under controlled conditions.
- **Early Testing:** Bypass UI scaffolding entirely, allowing deep-system testing and balance tuning before front-end implementation begins.

![PlanetFactory nuke command for stress test](/assets/uploads/nuke_command.webp)

### Collaborative Development

During the process of developing the system, I've received continuous feedback and suggestions from a friend. He's been actively using the tool while developing his own game [Bengan Box](https://store.steampowered.com/app/2269150/Bengan_Box/) and been able to give suggestions on several parts of the system. The autocomplete wouldn't have been as advanced as it is without his feedback - neither would it be as optimized as it now is with the reflection.