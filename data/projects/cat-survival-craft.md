---
id: cat-survival-craft
order: 40
navTitle: Cat Survival Craft
section: Network and tools
links:
  github: ''
card:
  type: Survival Craft Prototype
  description: My Futuregames graduation project, a solo prototype focused on survival-crafting systems, inventory flow, and cats.
  image: /assets/uploads/cat-survival-00.webp
  imageCaption: Cat Survival Craft prototype
  duration: ''
  teamSize: 1
pageTitle: Project - Cat Survival Craft
heroImage: /assets/uploads/cat-survival.webp
heroVideoUrl: ''
projectName: Cat Survival Craft
projectType: 'Survival Craft Prototype · Futuregames Graduation Project'
flairs:
- Unity 6
- C#
- Networking (NGO)
- Systems Architecture
- Futuregames
projectInfo:
- label: Project
  value: Graduation project, Futuregames
- label: Team Size
  value: 1
- label: Engine
  value: Unity 6
- label: Language
  value: C#
- label: Duration
  value: ''
highlights:
- Built a server-authoritative inventory with per-inventory access rules, used for players, chests and stations
- Split items into 2-byte stackables and unique instances with their own data, like durability
- Validated all crafting on the server, reserving slots before ingredients are used up
- Replicated player and AI state as a networked action stack of 1-byte action IDs
galleryImages:
- /assets/uploads/cat-survival-00.webp
- /assets/uploads/cat-survival-inventory-00.png
- /assets/uploads/cat-survival-inventory-01.png
videoURL: /assets/uploads/cat-survival.mp4
---

Cat Survival Craft is my graduation project at Futuregames: a solo multiplayer survival-crafting prototype in Unity 6, built with Netcode for GameObjects. You gather resources, craft tools and build a base together with other players, and the cats were meant to be at the heart of it. Most of my time went into the systems underneath: a server-authoritative inventory, item data, crafting, building and saving.

The player character model is by [Felicia Sjöqvist](https://www.artstation.com/fillasqvist).

## Server-Authoritative Inventory

Every inventory in the game, the player's own, a chest, a furnace, is the same `Inventory` component, and only the server ever changes it. Clients don't move items themselves; they ask the server to, and the server checks the request before doing anything.

Each inventory has an access mode that decides who can see and touch it: `OwnerOnly` for the player's own inventory, `Everyone` for shared storage, and proximity versions of both, so you have to stand next to a chest to use it. The same check is used in both directions: a client can't send a request for an inventory it can't access, and the server only sends an inventory's contents to clients that can access it.

```csharp Moving an item from one inventory to another
[Rpc(SendTo.Server)]
public void SwapSlotToInventoryServerRpc(int fromIndex, ulong targetInventoryNetworkID, int toIndex = -1, RpcParams rpcParams = default)
{
    ulong senderClientId = rpcParams.Receive.SenderClientId;

    if (!CanClientAccess(senderClientId))
        return; // can't take from an inventory you can't access

    // ... look up the target inventory by its NetworkObject id ...

    if (!targetInventory.CanClientAccess(senderClientId))
        return; // or put things into one

    SwapSlotToInventory(fromIndex, targetInventory, toIndex);
}
```

Every change goes through a single mutation wrapper that refuses nested mutations and sends the result to the clients that can see the inventory, either a single slot or the whole inventory. Inventories can also register validators, so a furnace's fuel slot only takes fuel and a growbed only takes seeds, without the inventory itself knowing about either.

## Stackable and Unique Items

Most items are just an ID and a count. An `ItemStack` is a 2-byte `ItemID`, a 2-byte quantity and an optional `Guid`, so a stack of 40 stones costs almost nothing to send.

Tools and weapons need their own state, like durability, so they can't just be a count. Those stacks carry a `Guid` that points to an `ItemInstance` in a server-side registry. The registry keeps track of which inventories hold each instance, sends the instance data only to clients that need it, and saves it along with the world. Moving an instanced item always moves exactly one item into an empty slot, so two different pickaxes never get merged into one stack.

## Crafting on the Server

Crafting follows the same rule: the client only says which recipe and how many, and the server does the rest. It checks that the recipe exists, that it's allowed at this crafting station, and that the player has the ingredients. For tools, which each take their own slot, it reserves one empty slot per output before using up any ingredients, so a full inventory can never eat your materials and give you nothing back.

```csharp Instanced outputs reserve their slots first
if (recipe.Output.Item.IsInstanced)
{
    int totalOutputAmount = recipe.Output.Amount * amount;
    var reservedSlots = new List<int>();
    for (int i = 0; i < inventory.SlotCount && reservedSlots.Count < totalOutputAmount; i++)
    {
        if (inventory.CanAddItem(recipe.Output.Item.ItemID, 1, i))
            reservedSlots.Add(i);
    }

    if (reservedSlots.Count < totalOutputAmount)
        return; // not enough room, nothing is consumed

    ConsumeIngredients(recipe, amount, inventory);
    foreach (int slotIndex in reservedSlots)
        inventory.AddItem(recipe.Output.Item.ItemID, 1, slotIndex);
}
```

Items, recipes, placeables and creatures are all defined in ScriptableObject databases, with an editor window that shows every database in one place and gives each entry its ID.

## Player State as a Networked Action Stack

What a character is doing (walking around, crafting, placing buildings, following, fleeing) lives on an action stack. Only the top action runs. Opening the crafting menu pushes a crafting action on top of the default one, and closing it pops back down. The stack itself comes from my own utility library, [UnityUtils](https://github.com/NoSlimes/UnityUtils); `NetworkActionStack` is the layer that makes it work in multiplayer.

Each action is a component on the character's prefab, and an editor script gives every action a fixed 1-byte ID when the prefab is edited (0 means "not set", so there's room for 255). The IDs are saved in the prefab, so the server and every client agree on them without sending anything.

The server owns the stack. Only the server can push or pop, and by default only the server runs the actions. Every frame it compares its stack to a `NetworkList<byte>` of action IDs and rewrites the list if they differ, so syncing a state change costs a few bytes. Clients listen for changes to that list and rebuild their own copy of the stack from the IDs:

```csharp Clients rebuild the stack from the synced IDs
private void RebuildStackFromNetList()
{
    if (IsServer) return;

    actionStack.Clear();
    for (int i = netActionIds.Count - 1; i >= 0; i--)
    {
        if (actionLookup.TryGetValue(netActionIds[i], out NetworkAction action))
            actionStack.PushAction(action, false); // false: don't re-run its setup
        else
            Debug.LogError($"Received unknown Action ID {netActionIds[i]} from server!");
    }
}
```

That way every client knows what each character is doing, for animations and UI. An action can also opt in to running on clients with the `UpdateOnClient` flag; when it's the top action, clients update it too. The player's default action and build mode use it, since they handle the player's own input and the building preview.

I've since moved `NetworkActionStack` into my utility library and made it event-driven: instead of comparing every frame, the server now only rewrites the list when an action is pushed or popped.

## Cats

The cats follow a player as their leader. When the leader attacks something, the cats join in, and when a cat gets hurt it runs from whatever hit it. All of it runs on the server, built on the same action stack as the player: following, attacking and fleeing are just actions pushed on and popped off. During development I tested them with my own [UniTerminal](/project.html?id=uniterminal) console, with commands like `test_follow_cat` and `test_damage_cat`.

The bigger plan was for the cats to be the players' pawns. Instead of doing everything yourself, you'd send your cats out to gather resources and do jobs for you, and progression would come from upgrading an actual cat tree at your base: the bigger the tree, the more cats you'd get. The prototype has the foundation for that: cats that follow a leader, fight with them and react to danger. Gathering and other jobs would fit in as more actions on the same stack.

## Also in the Project

- **Building:** a build mode inspired by Valheim's, with snapping, opened by holding the hammer. Placed buildings can be removed again and drop their contents.
- **Processing stations:** furnaces and growbeds that work over time, using the same inventories as everything else.
- **Saving:** anything that needs saving implements `ISaveable` with its own save and load priority. The world is saved to JSON, and inspired by Minecraft's saves, each player gets their own file keyed by their player ID. That makes it easy to load just the player who is joining, and to reset a single player by deleting their file.
- **World:** resource nodes to gather from, and enemies that spawn in zones.
