export const TEMPLATES = ["cli", "web", "game"];

const CLI_SOURCE = `# A small command line program.
# Run it with: boss run main.boss
print("Hello from Boss!")
let name = input("Your name: ")
print("Hi, {name}! This is a small Boss program.")
`;

const WEB_SOURCE = `# A small web page.
# Build it with: boss build main.boss --html
# Then open main.html in a browser.
import "page" as page

page.set_title("My Boss page")
let body = page.body()

let title = page.create("h1")
page.set_text(title, "Hello from Boss")
page.append(body, title)

let button = page.create("button")
page.set_text(button, "Click me")
page.append(body, button)

let clicks = 0
page.on_click(button, function()
  clicks = clicks + 1
  page.set_text(button, "Clicked {clicks} times")
end)
`;

const GAME_SOURCE = `# A small game.
# Build it with: boss build main.boss --html
# Then open main.html in a browser. Move with the arrow keys or touch.
import "game" as game

let screen = game.open(480, 300)
let x = 240
let y = 150

function update(frame)
  if game.key_down(screen, "left")
    x = x - 160 * frame.dt
  end
  if game.key_down(screen, "right")
    x = x + 160 * frame.dt
  end
  if game.touch_active(screen)
    x = game.touch_x(screen)
  end
  if x < 18
    x = 18
  end
  if x > 462
    x = 462
  end
  game.clear(screen, "#111827")
  game.circle(screen, x, y, 16, "#f59e0b")
end

game.on_frame(screen, update)
`;

export function projectFiles(template) {
  if (template === "web") {
    return { "main.boss": WEB_SOURCE, mode: "page" };
  }
  if (template === "game") {
    return { "main.boss": GAME_SOURCE, mode: "game" };
  }
  return { "main.boss": CLI_SOURCE, mode: "cli" };
}
