import json
import sys

import pyautogui


ALLOWED_KEYS = {
    "enter",
    "backspace",
    "space",
    "tab",
    "esc",
    "up",
    "down",
    "left",
    "right",
}

pyautogui.FAILSAFE = True
pyautogui.PAUSE = 0.02


def is_integer(value):
    return isinstance(value, int) and not isinstance(value, bool)


def execute(message):
    if not isinstance(message, dict) or message.get("type") != "command":
        raise ValueError("Invalid command format.")

    action = message.get("action")

    if action == "move":
        x = message.get("x")
        y = message.get("y")
        if not is_integer(x) or not is_integer(y) or abs(x) > 100 or abs(y) > 100:
            raise ValueError("Invalid mouse movement.")
        pyautogui.moveRel(x, y)
    elif action == "click":
        pyautogui.click()
    elif action == "right_click":
        pyautogui.rightClick()
    elif action == "scroll":
        amount = message.get("amount")
        if not is_integer(amount) or abs(amount) > 10:
            raise ValueError("Invalid scroll amount.")
        pyautogui.scroll(amount)
    elif action == "key":
        key = message.get("key")
        if not isinstance(key, str) or key not in ALLOWED_KEYS:
            raise ValueError("Key is not allowed.")
        pyautogui.press(key)
    else:
        raise ValueError("Action is not allowed.")


def main():
    for line in sys.stdin:
        try:
            execute(json.loads(line))
        except (json.JSONDecodeError, ValueError) as error:
            print(f"Command rejected: {error}", file=sys.stderr, flush=True)
        except Exception as error:
            print(f"Controller error: {error}", file=sys.stderr, flush=True)


if __name__ == "__main__":
    main()
