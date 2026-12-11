import os
import runpy
import sys
import unittest
from pathlib import Path
from types import ModuleType
from unittest.mock import MagicMock, patch


ADAPTER = Path(__file__).resolve().parents[1] / 'scripts' / 'server' / 'rag-qwen-adapter.py'


class QwenAdapterTests(unittest.TestCase):
    def setUp(self):
        requests = ModuleType('requests')
        requests.get = MagicMock()
        requests.RequestException = type('RequestException', (Exception,), {})
        rag = ModuleType('rag')
        rag.__path__ = []
        service = ModuleType('rag.service')
        service.app = MagicMock()
        service.app.router.routes = []
        service.app.get.return_value = lambda handler: handler
        service.Depends = MagicMock()
        service.require_service_key = MagicMock()
        service.warm = MagicMock()
        tutor = ModuleType('rag.tutor')
        tutor.Tutor = MagicMock()
        modules = {'requests': requests, 'rag': rag, 'rag.service': service, 'rag.tutor': tutor}

        with patch.dict(sys.modules, modules), patch.dict(os.environ, {
            'NIPRAS_SERVICE_KEY': 'test-key', 'NIPRAS_TUTOR_MODEL': 'fixture-qwen'
        }), patch.object(Path, 'read_text', side_effect=FileNotFoundError) as read_key:
            self.adapter = runpy.run_path(str(ADAPTER))
        self.response = requests.get.return_value.__enter__.return_value
        self.request_error = requests.RequestException
        self.tutor = tutor.Tutor
        self.read_key = read_key

    def test_environment_key_does_not_read_default_file(self):
        self.read_key.assert_not_called()
        self.assertEqual(self.adapter['KEY'], 'test-key')

    def test_configured_model_is_used_in_tutor_and_payload(self):
        self.assertEqual(self.tutor.call_args.kwargs['model'], 'fixture-qwen')
        self.assertEqual(self.adapter['payload']('سؤال')['model'], 'fixture-qwen')

    def test_health_requires_the_configured_model_to_be_listed(self):
        self.response.json.return_value = {'data': [{'id': 'fixture-qwen'}]}
        self.assertTrue(self.adapter['model_reachable']())
        self.response.json.return_value = {'data': [{'id': 'other-model'}]}
        self.assertFalse(self.adapter['model_reachable']())

    def test_health_survives_bad_or_unavailable_inventory(self):
        self.response.json.side_effect = ValueError('Malformed JSON')
        self.assertFalse(self.adapter['model_reachable']())
        self.response.raise_for_status.side_effect = self.request_error('Unavailable')
        self.assertFalse(self.adapter['model_reachable']())
