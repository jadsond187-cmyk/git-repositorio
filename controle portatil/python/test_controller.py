import sys
import types
import unittest
from unittest.mock import Mock


pyautogui = types.SimpleNamespace(
    moveRel=Mock(),
    click=Mock(),
    rightClick=Mock(),
    scroll=Mock(),
    press=Mock(),
)
sys.modules["pyautogui"] = pyautogui

import controller


class ControllerTests(unittest.TestCase):
    def setUp(self):
        pyautogui.moveRel.reset_mock()
        pyautogui.click.reset_mock()
        pyautogui.rightClick.reset_mock()
        pyautogui.scroll.reset_mock()
        pyautogui.press.reset_mock()

    def test_executes_allowed_mouse_commands(self):
        controller.execute({
            "type": "command",
            "action": "move",
            "x": 100,
            "y": -100,
        })
        controller.execute({"type": "command", "action": "click"})
        controller.execute({"type": "command", "action": "right_click"})
        controller.execute({
            "type": "command",
            "action": "scroll",
            "amount": -10,
        })

        pyautogui.moveRel.assert_called_once_with(100, -100)
        pyautogui.click.assert_called_once_with()
        pyautogui.rightClick.assert_called_once_with()
        pyautogui.scroll.assert_called_once_with(-10)

    def test_rejects_out_of_range_or_unlisted_commands(self):
        invalid_commands = [
            {"type": "command", "action": "move", "x": 101, "y": 0},
            {"type": "command", "action": "move", "x": True, "y": 0},
            {"type": "command", "action": "scroll", "amount": 11},
            {"type": "command", "action": "key", "key": "a"},
            {"type": "command", "action": "execute"},
            {"type": "execute", "action": "click"},
        ]

        for command in invalid_commands:
            with self.subTest(command=command):
                with self.assertRaises(ValueError):
                    controller.execute(command)

        pyautogui.moveRel.assert_not_called()
        pyautogui.scroll.assert_not_called()
        pyautogui.press.assert_not_called()

    def test_accepts_only_allowlisted_keys(self):
        controller.execute({
            "type": "command",
            "action": "key",
            "key": "enter",
        })
        pyautogui.press.assert_called_once_with("enter")
